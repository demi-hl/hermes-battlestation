import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import yaml from "js-yaml";
import { resolvedHermesBin } from "@/lib/app-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Hermes MoA presets. Reads `hermes moa list` for the CLI source-of-truth text,
 * then edits ONLY the top-level `moa` block in config.yaml. The billing-sensitive
 * top-level `model` block is never rewritten; a byte-for-byte safety check guards
 * that invariant on every write.
 */

type UnknownRecord = Record<string, unknown>;

interface ModelRef {
  provider: string;
  model: string;
}

interface MoaPresetConfig {
  reference_models: ModelRef[];
  aggregator: ModelRef;
  reference_temperature?: number;
  aggregator_temperature?: number;
  max_tokens?: number;
  refine_rounds?: number;
  enabled: boolean;
}

interface InternalMoaConfig {
  default_preset: string;
  active_preset: string;
  presets: Record<string, MoaPresetConfig>;
}

interface ClientPreset extends MoaPresetConfig {
  name: string;
}

const HOME = process.env.HOME && process.env.HOME !== "~" ? process.env.HOME : os.homedir();
const rawHermesHome = process.env.HERMES_HOME || path.join(HOME, ".hermes");
const HERMES_HOME = rawHermesHome.startsWith("~/")
  ? path.join(HOME, rawHermesHome.slice(2))
  : rawHermesHome;
const CONFIG_PATH = path.join(HERMES_HOME, "config.yaml");

const PRESET_NAME_RX = /^[A-Za-z0-9._-]{1,64}$/;
const PROVIDER_RX = /^[A-Za-z0-9._-]{1,80}$/;
const MODEL_RX = /^[A-Za-z0-9._/:@+-]{1,200}$/;

function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function finiteNumber(value: unknown): number | undefined {
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function intNumber(value: unknown): number | undefined {
  const n = finiteNumber(value);
  if (n === undefined) return undefined;
  return Math.max(0, Math.trunc(n));
}

function cleanModelRef(value: unknown): ModelRef | null {
  if (!isRecord(value)) return null;
  const provider = stringValue(value.provider).trim();
  const model = stringValue(value.model).trim();
  if (!PROVIDER_RX.test(provider) || !MODEL_RX.test(model)) return null;
  return { provider, model };
}

function normalizePreset(value: unknown): MoaPresetConfig | null {
  if (!isRecord(value)) return null;
  const referenceModels = Array.isArray(value.reference_models)
    ? value.reference_models.map(cleanModelRef).filter((m): m is ModelRef => Boolean(m))
    : [];
  const aggregator = cleanModelRef(value.aggregator);
  if (!aggregator) return null;
  return {
    reference_models: referenceModels,
    aggregator,
    reference_temperature: finiteNumber(value.reference_temperature),
    aggregator_temperature: finiteNumber(value.aggregator_temperature),
    max_tokens: intNumber(value.max_tokens),
    refine_rounds: intNumber(value.refine_rounds),
    enabled: value.enabled !== false,
  };
}

function readMoa(root: unknown): InternalMoaConfig {
  const cfg = isRecord(root) ? root : {};
  const moaRaw = isRecord(cfg.moa) ? cfg.moa : {};
  const presetsRaw = isRecord(moaRaw.presets) ? moaRaw.presets : {};
  const presets: Record<string, MoaPresetConfig> = {};
  for (const [name, rawPreset] of Object.entries(presetsRaw)) {
    if (!PRESET_NAME_RX.test(name)) continue;
    const preset = normalizePreset(rawPreset);
    if (preset) presets[name] = preset;
  }
  const defaultPreset = stringValue(moaRaw.default_preset).trim();
  const activePreset = stringValue(moaRaw.active_preset).trim();
  return {
    default_preset: defaultPreset,
    active_preset: activePreset,
    presets,
  };
}

async function readRootConfig(): Promise<{ raw: string; moa: InternalMoaConfig }> {
  let raw = "";
  try {
    raw = await fs.readFile(CONFIG_PATH, "utf8");
  } catch {
    raw = "";
  }
  const parsed = raw.trim() ? yaml.load(raw) : {};
  return { raw, moa: readMoa(parsed) };
}

function toClient(moa: InternalMoaConfig) {
  const presets: ClientPreset[] = Object.entries(moa.presets).map(([name, preset]) => ({
    name,
    ...preset,
  }));
  return {
    activePreset: moa.active_preset || moa.default_preset || "",
    defaultPreset: moa.default_preset || moa.active_preset || "",
    presets,
  };
}

function cliMoaList(hermesBin: string): Promise<{ ok: boolean; text: string; error?: string }> {
  return new Promise((resolve) => {
    execFile(
      hermesBin,
      ["moa", "list"],
      { timeout: 8000, maxBuffer: 512 * 1024, env: process.env },
      (err, stdout, stderr) => {
        const text = String(stdout || "").trim();
        const detail = String(stderr || "").trim();
        if (err) {
          resolve({ ok: false, text, error: detail || err.message });
          return;
        }
        resolve({ ok: true, text });
      },
    );
  });
}

function topLevelKeyIndex(lines: string[], key: string): number {
  const rx = new RegExp(`^${key}\\s*:`);
  return lines.findIndex((line) => rx.test(line));
}

function nextTopLevelIndex(lines: string[], start: number): number {
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^[^\s#][^:\n]*\s*:/.test(line)) return i;
  }
  return lines.length;
}

function splitLines(raw: string): string[] {
  return raw.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

function extractTopLevelBlock(raw: string, key: string): string {
  const lines = splitLines(raw);
  const start = topLevelKeyIndex(lines, key);
  if (start < 0) return "";
  return lines.slice(start, nextTopLevelIndex(lines, start)).join("");
}

function replaceTopLevelBlock(raw: string, key: string, block: string): string {
  const normalizedBlock = block.endsWith("\n") ? block : `${block}\n`;
  const lines = splitLines(raw);
  const blockLines = splitLines(normalizedBlock);
  const start = topLevelKeyIndex(lines, key);
  if (start < 0) {
    const prefix = raw && !raw.endsWith("\n") ? `${raw}\n` : raw;
    const separator = prefix && !prefix.endsWith("\n\n") ? "\n" : "";
    return `${prefix}${separator}${normalizedBlock}`;
  }
  const end = nextTopLevelIndex(lines, start);
  return [...lines.slice(0, start), ...blockLines, ...lines.slice(end)].join("");
}

function serializablePreset(preset: MoaPresetConfig): UnknownRecord {
  const out: UnknownRecord = {
    reference_models: preset.reference_models,
    aggregator: preset.aggregator,
  };
  if (preset.reference_temperature !== undefined) {
    out.reference_temperature = preset.reference_temperature;
  }
  if (preset.aggregator_temperature !== undefined) {
    out.aggregator_temperature = preset.aggregator_temperature;
  }
  if (preset.max_tokens !== undefined) out.max_tokens = preset.max_tokens;
  out.enabled = preset.enabled;
  if (preset.refine_rounds !== undefined) out.refine_rounds = preset.refine_rounds;
  return out;
}

function serializableMoa(moa: InternalMoaConfig): UnknownRecord {
  const presets: Record<string, UnknownRecord> = {};
  for (const [name, preset] of Object.entries(moa.presets)) {
    presets[name] = serializablePreset(preset);
  }
  return {
    default_preset: moa.default_preset,
    active_preset: moa.active_preset,
    presets,
  };
}

async function writeMoaOnly(raw: string, moa: InternalMoaConfig): Promise<void> {
  const beforeModelBlock = extractTopLevelBlock(raw, "model");
  const moaYaml = yaml.dump(
    { moa: serializableMoa(moa) },
    { lineWidth: -1, noRefs: true, sortKeys: false },
  );
  const nextRaw = replaceTopLevelBlock(raw, "moa", moaYaml);
  const afterModelBlock = extractTopLevelBlock(nextRaw, "model");
  if (beforeModelBlock !== afterModelBlock) {
    throw new Error("safety check failed: model block would change");
  }

  await fs.mkdir(path.dirname(CONFIG_PATH), { recursive: true });
  await fs.copyFile(CONFIG_PATH, `${CONFIG_PATH}.bak`).catch(() => {});
  const tmp = `${CONFIG_PATH}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tmp, nextRaw, "utf8");
  await fs.rename(tmp, CONFIG_PATH);
}

function parsePresetInput(value: unknown): MoaPresetConfig | null {
  const preset = normalizePreset(value);
  if (!preset || preset.reference_models.length === 0) return null;
  return preset;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function GET() {
  const [{ moa }, hermesBin] = await Promise.all([readRootConfig(), resolvedHermesBin()]);
  const cli = await cliMoaList(hermesBin);
  return NextResponse.json({
    configPath: CONFIG_PATH,
    hermesBin,
    cli,
    moa: toClient(moa),
    fetchedAt: new Date().toISOString(),
  });
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: "object body required" }, { status: 400 });
  }

  const action = stringValue(body.action).trim();
  const { raw, moa } = await readRootConfig();

  if (action === "set-active") {
    const preset = stringValue(body.preset).trim();
    if (!PRESET_NAME_RX.test(preset) || !moa.presets[preset]) {
      return NextResponse.json({ error: "unknown preset" }, { status: 400 });
    }
    const next: InternalMoaConfig = {
      ...moa,
      default_preset: preset,
      active_preset: preset,
    };
    try {
      await writeMoaOnly(raw, next);
    } catch (error) {
      return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
    }
    return NextResponse.json({ ok: true, moa: toClient(next), configPath: CONFIG_PATH });
  }

  if (action === "update-preset") {
    const name = stringValue(body.preset).trim();
    if (!PRESET_NAME_RX.test(name) || !moa.presets[name]) {
      return NextResponse.json({ error: "unknown preset" }, { status: 400 });
    }
    const preset = parsePresetInput(body.config);
    if (!preset) {
      return NextResponse.json(
        { error: "invalid preset: reference_models and aggregator are required" },
        { status: 400 },
      );
    }
    const next: InternalMoaConfig = {
      ...moa,
      presets: {
        ...moa.presets,
        [name]: preset,
      },
    };
    try {
      await writeMoaOnly(raw, next);
    } catch (error) {
      return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
    }
    return NextResponse.json({ ok: true, moa: toClient(next), configPath: CONFIG_PATH });
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
