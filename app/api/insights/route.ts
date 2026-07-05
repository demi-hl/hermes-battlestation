import { NextResponse } from "next/server";
import { run, scrubPaths } from "@/lib/exec";
import { cached, bust } from "@/lib/cache";
import { resolvedHermesBin } from "@/lib/app-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Learning-loop insights. `hermes insights` has no --json flag, but its
 * "Overview" block is a fixed label/number grid we can parse deterministically
 * (input/output/total tokens, sessions, messages, tool calls, active window).
 * We surface ONLY the numbers we can read verbatim — anything unparsed is
 * dropped rather than guessed. Cached 60s; `?refresh=1` busts.
 */

interface InsightsPayload {
  days: number;
  period: string | null;
  sessions: number | null;
  messages: number | null;
  toolCalls: number | null;
  userMessages: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  activeTime: string | null;
  avgSession: string | null;
  fetchedAt: string;
}

/** Pull the integer following `label:` on the insights grid (commas stripped). */
function num(text: string, label: string): number | null {
  const m = text.match(new RegExp(`${label}\\s*:?\\s+([\\d,]+)`, "i"));
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

/** Pull a short freeform value (active time, avg session) up to a double-space. */
function str(text: string, label: string): string | null {
  const m = text.match(new RegExp(`${label}\\s*:?\\s+(~?[^\\n]+?)(?:\\s{2,}|\\n|$)`, "i"));
  return m ? m[1].trim() : null;
}

function parseInsights(text: string, days: number): InsightsPayload | null {
  const totalTokens = num(text, "Total tokens");
  const sessions = num(text, "Sessions");
  // Require at least one anchor number, else the output shape changed — omit.
  if (totalTokens == null && sessions == null) return null;
  const periodM = text.match(/Period:\s*([^\n]+)/i);
  return {
    days,
    period: periodM ? periodM[1].trim() : null,
    sessions,
    messages: num(text, "Messages"),
    toolCalls: num(text, "Tool calls"),
    userMessages: num(text, "User messages"),
    inputTokens: num(text, "Input tokens"),
    outputTokens: num(text, "Output tokens"),
    totalTokens,
    activeTime: str(text, "Active time"),
    avgSession: str(text, "Avg session"),
    fetchedAt: new Date().toISOString(),
  };
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const days = Math.min(
    365,
    Math.max(1, parseInt(url.searchParams.get("days") ?? "30", 10) || 30),
  );
  const key = `insights:${days}`;
  if (url.searchParams.get("refresh") === "1") bust(key);
  try {
    const payload = await cached<InsightsPayload>(key, 60_000, async () => {
      const bin = await resolvedHermesBin();
      const r = await run(`${bin} insights --days ${days}`, { timeoutMs: 20000 });
      if (!r.ok) {
        throw new Error(scrubPaths(r.stderr || "insights command failed").slice(0, 300));
      }
      const parsed = parseInsights(r.stdout, days);
      if (!parsed) throw new Error("insights output not machine-readable");
      return parsed;
    });
    return NextResponse.json(payload);
  } catch (e) {
    return NextResponse.json(
      { error: scrubPaths(String(e)).slice(0, 300) },
      { status: 500 },
    );
  }
}
