import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import type { ApiEnvelope } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Live slash-command registry for the chat Composer. The source of truth is the
 * Hermes CLI's COMMAND_REGISTRY (hermes_cli/commands.py), so newly-shipped
 * commands (fleet, orchestrate, moa, goal, subgoal, steer, queue, ...) appear
 * automatically instead of drifting against a hardcoded list. Falls back to a
 * curated set on a box with no agent checkout (published app / fresh clone).
 */

export interface SlashCommand {
  name: string;
  desc: string;
  category?: string;
  needsInput?: boolean;
  aliases?: string[];
}

// Commands that make no sense from a chat surface (pure TUI screen controls).
const HIDE = new Set([
  "redraw",
  "clear",
  "statusbar",
  "timestamps",
  "footer",
  "indicator",
  "busy",
  "verbose",
  "whoami",
]);

const CURATED_FALLBACK: SlashCommand[] = [
  { name: "fleet", desc: "Decompose + dispatch across worker machines", category: "Session", needsInput: true },
  { name: "orchestrate", desc: "Role-split pipeline on this box (plan/build/gate)", category: "Session", needsInput: true },
  { name: "moa", desc: "Run one prompt through the Mixture-of-Agents preset", category: "Session", needsInput: true },
  { name: "goal", desc: "Set a standing goal across turns", category: "Session", needsInput: true },
  { name: "subgoal", desc: "Add criteria to the active goal", category: "Session", needsInput: true },
  { name: "agents", desc: "Show active agents and running tasks", category: "Session" },
  { name: "steer", desc: "Inject a message after the next tool call", category: "Session", needsInput: true },
  { name: "queue", desc: "Queue a prompt for the next turn", category: "Session", needsInput: true },
  { name: "background", desc: "Run a prompt in the background", category: "Session", needsInput: true },
  { name: "handoff", desc: "Hand this session to a messaging platform", category: "Session" },
  { name: "compress", desc: "Compress context, free up tokens", category: "Session" },
  { name: "new", desc: "Start a fresh session", category: "Session" },
  { name: "skills", desc: "Search, install, inspect, manage skills", category: "Skills" },
  { name: "learn", desc: "Learn a reusable skill from anything", category: "Skills", needsInput: true },
  { name: "cron", desc: "Manage scheduled tasks", category: "Automation" },
  { name: "memory", desc: "Review pending memory writes", category: "Memory" },
  { name: "model", desc: "Switch model", category: "Config", needsInput: true },
  { name: "status", desc: "Session, model, token, context info", category: "Config" },
];

const DUMPER = `
import json
try:
    from hermes_cli.commands import COMMAND_REGISTRY
except Exception as e:
    print(json.dumps({"error": str(e)}))
    raise SystemExit(0)
out = []
for c in COMMAND_REGISTRY:
    n = getattr(c, "name", None)
    if not n:
        continue
    if getattr(c, "cli_only", False):
        continue
    out.append({
        "name": n,
        "desc": (getattr(c, "description", "") or "").strip(),
        "category": getattr(c, "category", None),
        "args_hint": getattr(c, "args_hint", None),
        "aliases": list(getattr(c, "aliases", []) or []),
    })
print(json.dumps(out))
`;

async function findVenvPython(): Promise<string | null> {
  const candidates = [
    process.env.HERMES_VENV_PYTHON,
    path.join(os.homedir(), ".hermes", "hermes-agent", "venv", "bin", "python"),
    path.join(os.homedir(), ".hermes", "hermes-agent", "venv", "Scripts", "python.exe"),
  ].filter(Boolean) as string[];
  for (const p of candidates) {
    try {
      await fs.access(p);
      return p;
    } catch {
      /* keep probing */
    }
  }
  return null;
}

interface RawCmd {
  name: string;
  desc: string;
  category?: string | null;
  args_hint?: string | null;
  aliases?: string[];
}

function execPython(py: string, code: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(py, ["-c", code], { timeout: 10000 }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout);
    });
  });
}

export async function GET() {
  let commands = CURATED_FALLBACK;
  try {
    const py = await findVenvPython();
    if (py) {
      const out = await execPython(py, DUMPER);
      const parsed = JSON.parse(out.trim()) as RawCmd[] | { error: string };
      if (Array.isArray(parsed)) {
        const live = parsed
          .filter((c) => !HIDE.has(c.name))
          .map<SlashCommand>((c) => ({
            name: c.name,
            desc: c.desc,
            category: c.category ?? undefined,
            needsInput: Boolean(c.args_hint),
            aliases: c.aliases && c.aliases.length ? c.aliases : undefined,
          }));
        if (live.length) commands = live;
      }
    }
  } catch {
    /* fall through to curated fallback */
  }

  const env: ApiEnvelope<SlashCommand[]> = {
    data: commands,
    fetchedAt: new Date().toISOString(),
  };
  return NextResponse.json(env);
}
