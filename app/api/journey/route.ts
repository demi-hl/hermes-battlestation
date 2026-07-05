import { NextResponse } from "next/server";
import { run, scrubPaths } from "@/lib/exec";
import { cached, bust } from "@/lib/cache";
import { resolvedHermesBin } from "@/lib/app-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Learning journey / Star Map graph. Shells the real `hermes journey --json`,
 * which emits the timeline of learned skills + memories over time (mirrors the
 * TUI `/journey` overlay). Cached 60s; a manual `?refresh=1` busts the entry so
 * the pull-to-refresh gesture recomputes. Only successful, non-empty parses are
 * cached — an empty `nodes` array throws inside `produce` so we never pin a bad
 * read.
 */

interface JourneyNode {
  id: string;
  label: string;
  kind: "skill" | "memory";
  timestamp: number;
  category: string;
  useCount: number;
  state: string;
  createdBy: string | null;
  pinned: boolean;
  memorySource?: string;
}

interface JourneyEdge {
  source: string;
  target: string;
}

interface JourneyPayload {
  nodes: JourneyNode[];
  edges: JourneyEdge[];
  clusters: unknown;
  stats: unknown;
  fetchedAt: string;
}

async function produceJourney(): Promise<JourneyPayload> {
  const bin = await resolvedHermesBin();
  const r = await run(`${bin} journey --json`, { timeoutMs: 20000 });
  if (!r.ok) {
    throw new Error(scrubPaths(r.stderr || "journey command failed").slice(0, 300));
  }
  const parsed = JSON.parse(r.stdout.trim()) as Partial<JourneyPayload>;
  const nodes = Array.isArray(parsed.nodes) ? parsed.nodes : [];
  if (nodes.length === 0) {
    // Don't cache an empty graph — treat as a transient/bad read.
    throw new Error("journey returned no nodes");
  }
  return {
    nodes: nodes as JourneyNode[],
    edges: Array.isArray(parsed.edges) ? (parsed.edges as JourneyEdge[]) : [],
    clusters: parsed.clusters ?? null,
    stats: parsed.stats ?? null,
    fetchedAt: new Date().toISOString(),
  };
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  if (url.searchParams.get("refresh") === "1") bust("journey");
  try {
    const payload = await cached<JourneyPayload>("journey", 60_000, produceJourney);
    return NextResponse.json(payload);
  } catch (e) {
    return NextResponse.json(
      { error: scrubPaths(String(e)).slice(0, 300) },
      { status: 500 },
    );
  }
}
