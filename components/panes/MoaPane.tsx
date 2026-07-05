"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Button, Switch } from "@/components/ui";
import { haptic } from "@/components/shell/haptics";
import { CheckIcon, ChevronDownIcon, MoaIcon } from "@/components/shell/icons";
import { cn } from "@/lib/utils";
import {
  Badge,
  PaneSkeleton,
  RefreshButton,
  SectionLabel,
  StateCard,
} from "./parts";

interface ModelRef {
  provider: string;
  model: string;
}

interface MoaPreset {
  name: string;
  reference_models: ModelRef[];
  aggregator: ModelRef;
  reference_temperature?: number;
  aggregator_temperature?: number;
  max_tokens?: number;
  refine_rounds?: number;
  enabled: boolean;
}

interface MoaPayload {
  configPath: string;
  hermesBin: string;
  cli: { ok: boolean; text: string; error?: string };
  moa: {
    activePreset: string;
    defaultPreset: string;
    presets: MoaPreset[];
  };
  fetchedAt: string;
}

interface ModelOption {
  id: string;
  label: string;
  provider: string;
  providerLabel?: string;
}

interface ModelsPayload {
  models?: ModelOption[];
}

type Busy = null | "load" | "save" | "active";

const FIELD_CLASS =
  "w-full rounded-[var(--radius-md)] border border-border bg-[color-mix(in_srgb,var(--midground)_4%,transparent)] px-3 py-2 font-mono-ui text-[0.78rem] text-midground outline-none placeholder:text-text-disabled focus-visible:ring-1 focus-visible:ring-midground/30";

function refValue(ref: ModelRef): string {
  return ref.provider && ref.model ? `${ref.provider}:${ref.model}` : "";
}

function splitRef(value: string): ModelRef {
  const idx = value.indexOf(":");
  if (idx <= 0) return { provider: "", model: "" };
  return { provider: value.slice(0, idx), model: value.slice(idx + 1) };
}

function clonePreset(preset: MoaPreset): MoaPreset {
  return {
    ...preset,
    reference_models: preset.reference_models.map((m) => ({ ...m })),
    aggregator: { ...preset.aggregator },
  };
}

function apiPreset(preset: MoaPreset) {
  return {
    reference_models: preset.reference_models,
    aggregator: preset.aggregator,
    reference_temperature: preset.reference_temperature,
    aggregator_temperature: preset.aggregator_temperature,
    max_tokens: preset.max_tokens,
    refine_rounds: preset.refine_rounds,
    enabled: preset.enabled,
  };
}

function samePreset(a?: MoaPreset, b?: MoaPreset): boolean {
  if (!a || !b) return true;
  return JSON.stringify(apiPreset(a)) === JSON.stringify(apiPreset(b));
}

function setOptionalNumber(raw: string, int = false): number | undefined {
  if (raw.trim() === "") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n)) return undefined;
  return int ? Math.max(0, Math.trunc(n)) : n;
}

function shortModel(ref: ModelRef): string {
  const tail = ref.model.includes("/") ? ref.model.slice(ref.model.lastIndexOf("/") + 1) : ref.model;
  return `${ref.provider}:${tail}`;
}

function SelectChevron() {
  return (
    <ChevronDownIcon
      width={14}
      height={14}
      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-tertiary"
    />
  );
}

function ModelSelect({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  ariaLabel: string;
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(FIELD_CLASS, "cursor-pointer appearance-none pr-9")}
      >
        {!value && <option value="">pick provider:model</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <SelectChevron />
    </div>
  );
}

function NumericField({
  label,
  value,
  min,
  step,
  onChange,
}: {
  label: string;
  value: number | undefined;
  min?: number;
  step?: number;
  onChange: (value: number | undefined) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-mono-ui text-[0.58rem] uppercase tracking-[0.14em] text-text-tertiary">
        {label}
      </span>
      <input
        type="number"
        inputMode="decimal"
        min={min}
        step={step}
        value={value ?? ""}
        onChange={(e) => onChange(setOptionalNumber(e.target.value, step === 1))}
        className={FIELD_CLASS}
      />
    </label>
  );
}

function PresetSummary({ preset }: { preset: MoaPreset }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[0.62rem] text-text-tertiary">
      {preset.reference_models.map((ref, i) => (
        <span key={`${ref.provider}-${ref.model}-${i}`} className="rounded-full border border-border px-2 py-[2px] font-mono-ui">
          {shortModel(ref)}
        </span>
      ))}
      <span className="font-mono-ui text-text-disabled">→</span>
      <span className="rounded-full border border-[color-mix(in_srgb,var(--midground)_28%,transparent)] px-2 py-[2px] font-mono-ui text-midground">
        {shortModel(preset.aggregator)}
      </span>
    </div>
  );
}

export function MoaPane() {
  const [payload, setPayload] = useState<MoaPayload | null>(null);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [drafts, setDrafts] = useState<Record<string, MoaPreset>>({});
  const [selected, setSelected] = useState<string>("");
  const [busy, setBusy] = useState<Busy>("load");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (spin = true) => {
    if (spin) setBusy("load");
    setError(null);
    try {
      const [moaRes, modelsRes] = await Promise.all([
        fetch("/api/moa", { cache: "no-store" }),
        fetch("/api/models", { cache: "no-store" }),
      ]);
      if (!moaRes.ok) throw new Error("failed to load MoA config");
      const nextPayload = (await moaRes.json()) as MoaPayload;
      setPayload(nextPayload);
      const nextDrafts = Object.fromEntries(
        nextPayload.moa.presets.map((preset) => [preset.name, clonePreset(preset)]),
      );
      setDrafts(nextDrafts);
      setSelected((prev) => {
        if (prev && nextDrafts[prev]) return prev;
        return (
          nextPayload.moa.activePreset ||
          nextPayload.moa.defaultPreset ||
          nextPayload.moa.presets[0]?.name ||
          ""
        );
      });
      if (modelsRes.ok) {
        const modelPayload = (await modelsRes.json()) as ModelsPayload;
        setModels(Array.isArray(modelPayload.models) ? modelPayload.models : []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "request failed");
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const serverPreset = payload?.moa.presets.find((preset) => preset.name === selected);
  const draft = selected ? drafts[selected] : undefined;
  const dirty = !samePreset(draft, serverPreset);

  const modelOptions = (() => {
    const seen = new Set<string>();
    const out: { value: string; label: string }[] = [];
    const add = (value: string, label = value) => {
      if (!value || seen.has(value)) return;
      seen.add(value);
      out.push({ value, label });
    };
    for (const model of models) {
      add(`${model.provider}:${model.id}`, `${model.providerLabel ?? model.provider}:${model.id}`);
    }
    for (const preset of payload?.moa.presets ?? []) {
      preset.reference_models.forEach((ref) => add(refValue(ref)));
      add(refValue(preset.aggregator));
    }
    return out.sort((a, b) => a.label.localeCompare(b.label));
  })();

  const patchDraft = (updater: (preset: MoaPreset) => MoaPreset) => {
    if (!selected) return;
    setDrafts((prev) => {
      const current = prev[selected];
      if (!current) return prev;
      return { ...prev, [selected]: updater(clonePreset(current)) };
    });
  };

  const setReference = (index: number, value: string) => {
    patchDraft((p) => {
      p.reference_models[index] = splitRef(value);
      return p;
    });
  };

  const removeReference = (index: number) => {
    patchDraft((p) => {
      p.reference_models = p.reference_models.filter((_, i) => i !== index);
      return p;
    });
  };

  const addReference = () => {
    const first = modelOptions[0]?.value ?? "";
    patchDraft((p) => {
      p.reference_models = [...p.reference_models, splitRef(first)];
      return p;
    });
  };

  const savePreset = async () => {
    if (!draft || !selected || !dirty) return;
    setBusy("save");
    setError(null);
    setNotice(null);
    haptic(12);
    try {
      const res = await fetch("/api/moa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update-preset", preset: selected, config: apiPreset(draft) }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "save failed");
      }
      setNotice(`saved ${selected}`);
      haptic(24);
      await load(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "save failed");
      haptic(30);
    } finally {
      setBusy(null);
    }
  };

  const activate = async (name: string) => {
    setBusy("active");
    setError(null);
    setNotice(null);
    haptic(10);
    try {
      const res = await fetch("/api/moa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set-active", preset: name }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "switch failed");
      }
      setNotice(`active preset → ${name}`);
      haptic(24);
      await load(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "switch failed");
      haptic(30);
    } finally {
      setBusy(null);
    }
  };

  const activePreset = payload?.moa.activePreset ?? "";
  const defaultPreset = payload?.moa.defaultPreset ?? "";
  const presets = payload?.moa.presets ?? [];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto flex min-h-full w-full max-w-[1080px] flex-col gap-5 px-5 pb-8 pt-3 lg:px-6"
    >
      <div className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-border bg-[color-mix(in_srgb,var(--midground)_3%,transparent)] px-3.5 py-3 backdrop-blur-sm">
        <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border text-midground">
          <span className="arc-border" aria-hidden />
          <MoaIcon width={19} height={19} />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="font-mondwest text-display text-[1rem] tracking-[0.06em] text-midground">
            MoA Routing
          </h1>
          <p className="truncate font-mono-ui text-[0.68rem] text-text-tertiary">
            {presets.length ? `${presets.length} presets · active ${activePreset || "off"}` : "mixture-of-agents presets"}
          </p>
        </div>
        {activePreset && <Badge tone="ok">{activePreset}</Badge>}
        <RefreshButton loading={busy === "load"} onClick={() => { haptic(6); void load(); }} />
      </div>

      <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[color-mix(in_srgb,var(--color-warning)_34%,transparent)] bg-[color-mix(in_srgb,var(--color-warning)_7%,transparent)] px-3 py-2">
        <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-[color:var(--color-warning)]" />
        <p className="text-[0.74rem] leading-relaxed text-text-secondary">
          Writes are scoped to <span className="font-mono-ui text-midground">config.yaml → moa</span> only.
          The top-level <span className="font-mono-ui text-midground">model</span> block is checked byte-for-byte before the atomic save lands.
        </p>
      </div>

      {error && (
        <div className="rounded-[var(--radius-md)] border border-[color-mix(in_srgb,var(--color-destructive)_38%,transparent)] bg-[color-mix(in_srgb,var(--color-destructive)_7%,transparent)] px-3 py-2 font-mono-ui text-[0.68rem] text-[color:var(--color-destructive)]">
          {error}
        </div>
      )}
      {notice && !error && (
        <div className="rounded-[var(--radius-md)] border border-[color-mix(in_srgb,var(--color-success)_38%,transparent)] bg-[color-mix(in_srgb,var(--color-success)_7%,transparent)] px-3 py-2 font-mono-ui text-[0.68rem] text-[color:var(--color-success)]">
          {notice}
        </div>
      )}

      {busy === "load" && !payload ? (
        <PaneSkeleton rows={5} />
      ) : !payload ? (
        <StateCard icon={MoaIcon} tone="danger" title="MoA unavailable" blurb={error ?? "Could not load Hermes MoA config."} />
      ) : presets.length === 0 ? (
        <StateCard icon={MoaIcon} title="No config presets" blurb="hermes moa list returned text, but config.yaml has no moa.presets block to edit." />
      ) : (
        <div className="grid min-h-0 gap-5 lg:grid-cols-[minmax(260px,0.82fr)_minmax(0,1.6fr)]">
          <section className="min-w-0">
            <SectionLabel right={<span className="font-mono-ui text-[0.6rem] text-text-tertiary">{payload.cli.ok ? "cli ok" : "cli warn"}</span>}>
              Presets
            </SectionLabel>
            <div className="flex flex-col gap-2">
              {presets.map((preset) => {
                const isActive = preset.name === activePreset;
                const isDefault = preset.name === defaultPreset;
                const isSelected = preset.name === selected;
                return (
                  <div
                    key={preset.name}
                    className={cn(
                      "rounded-[var(--radius-lg)] border p-2.5 transition-colors",
                      isSelected
                        ? "border-[color-mix(in_srgb,var(--midground)_38%,transparent)] bg-[color-mix(in_srgb,var(--midground)_7%,transparent)]"
                        : "border-border bg-[color-mix(in_srgb,var(--midground)_3%,transparent)]",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelected(preset.name)}
                      className="w-full rounded-[var(--radius-md)] p-1 text-left outline-none focus-visible:ring-1 focus-visible:ring-midground/30"
                      aria-pressed={isSelected}
                    >
                      <span className="flex items-center gap-2">
                        <span className="font-mondwest text-display text-[0.82rem] tracking-[0.06em] text-midground">
                          {preset.name}
                        </span>
                        {isActive && <Badge tone="ok">active</Badge>}
                        {isDefault && !isActive && <Badge tone="accent">default</Badge>}
                        {!preset.enabled && <Badge tone="warn">off</Badge>}
                        {isSelected && <CheckIcon width={13} height={13} className="ml-auto text-midground" />}
                      </span>
                      <PresetSummary preset={preset} />
                    </button>
                    <div className="mt-2 flex items-center gap-2 px-1">
                      <span className="font-mono-ui text-[0.58rem] text-text-tertiary">
                        {preset.reference_models.length} refs · {preset.refine_rounds ?? 0} refine
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        ghost
                        disabled={isActive || busy !== null}
                        onClick={() => void activate(preset.name)}
                        className="ml-auto"
                      >
                        {isActive ? "active" : "make active"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="min-w-0 rounded-[var(--radius-lg)] border border-border bg-[color-mix(in_srgb,var(--midground)_3%,transparent)] p-3.5 lg:p-4">
            {draft && (
              <div className="flex flex-col gap-5">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <SectionLabel right={dirty ? <Badge tone="warn">unsaved</Badge> : <Badge tone="muted">synced</Badge>}>
                      Edit {draft.name}
                    </SectionLabel>
                    <p className="px-1 text-[0.74rem] leading-relaxed text-text-tertiary">
                      Choose provider:model for each reference slot, then pick the aggregator that synthesizes the final answer.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!dirty || busy !== null || draft.reference_models.length === 0}
                    onClick={() => void savePreset()}
                  >
                    {busy === "save" ? "saving…" : "save"}
                  </Button>
                </div>

                <div>
                  <SectionLabel right={<span className="font-mono-ui text-[0.6rem] text-text-tertiary">{draft.reference_models.length} slots</span>}>
                    Reference Models
                  </SectionLabel>
                  <div className="flex flex-col gap-2">
                    {draft.reference_models.map((ref, index) => (
                      <div key={`${index}-${refValue(ref)}`} className="flex items-center gap-2 rounded-[var(--radius-md)] border border-border bg-[color-mix(in_srgb,var(--midground)_2%,transparent)] p-2">
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-[var(--radius-sm)] border border-border font-mono-ui text-[0.62rem] text-text-tertiary">
                          {index + 1}
                        </span>
                        <ModelSelect
                          ariaLabel={`Reference model ${index + 1}`}
                          value={refValue(ref)}
                          options={modelOptions}
                          onChange={(value) => setReference(index, value)}
                        />
                        <Button
                          type="button"
                          size="sm"
                          ghost
                          disabled={draft.reference_models.length <= 1}
                          onClick={() => removeReference(index)}
                        >
                          remove
                        </Button>
                      </div>
                    ))}
                    <Button type="button" outlined invert size="sm" onClick={addReference} className="justify-center">
                      add reference slot
                    </Button>
                  </div>
                </div>

                <div>
                  <SectionLabel>Aggregator</SectionLabel>
                  <div className="rounded-[var(--radius-md)] border border-border bg-[color-mix(in_srgb,var(--midground)_2%,transparent)] p-2">
                    <ModelSelect
                      ariaLabel="Aggregator model"
                      value={refValue(draft.aggregator)}
                      options={modelOptions}
                      onChange={(value) => patchDraft((p) => ({ ...p, aggregator: splitRef(value) }))}
                    />
                  </div>
                </div>

                <div>
                  <SectionLabel>Runtime Knobs</SectionLabel>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <NumericField
                      label="Reference temp"
                      value={draft.reference_temperature}
                      min={0}
                      step={0.1}
                      onChange={(value) => patchDraft((p) => ({ ...p, reference_temperature: value }))}
                    />
                    <NumericField
                      label="Aggregator temp"
                      value={draft.aggregator_temperature}
                      min={0}
                      step={0.1}
                      onChange={(value) => patchDraft((p) => ({ ...p, aggregator_temperature: value }))}
                    />
                    <NumericField
                      label="Max tokens"
                      value={draft.max_tokens}
                      min={1}
                      step={1}
                      onChange={(value) => patchDraft((p) => ({ ...p, max_tokens: value }))}
                    />
                    <NumericField
                      label="Refine rounds"
                      value={draft.refine_rounds}
                      min={0}
                      step={1}
                      onChange={(value) => patchDraft((p) => ({ ...p, refine_rounds: value }))}
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between rounded-[var(--radius-md)] border border-border px-3 py-2">
                    <div>
                      <p className="font-mono-ui text-[0.62rem] uppercase tracking-[0.14em] text-text-tertiary">Preset enabled</p>
                      <p className="mt-0.5 text-[0.72rem] text-text-secondary">Disabled presets remain visible but should not be selected for routing.</p>
                    </div>
                    <Switch
                      checked={draft.enabled}
                      onCheckedChange={(checked) => patchDraft((p) => ({ ...p, enabled: checked }))}
                    />
                  </div>
                </div>

                <div className="border-t border-border pt-3">
                  <SectionLabel right={<span className="font-mono-ui text-[0.58rem] text-text-tertiary">{payload.configPath}</span>}>
                    hermes moa list
                  </SectionLabel>
                  <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-[var(--radius-md)] border border-border bg-[color-mix(in_srgb,var(--background-base)_62%,transparent)] p-3 font-mono-ui text-[0.66rem] leading-relaxed text-text-secondary">
                    {payload.cli.text || payload.cli.error || "No CLI output."}
                  </pre>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </motion.div>
  );
}
