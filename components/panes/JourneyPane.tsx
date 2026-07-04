"use client";

import { useMemo } from "react";
import { motion } from "framer-motion";
import { usePolling } from "@/components/usePolling";
import { compactNumber } from "@/lib/format";
import { haptic } from "@/components/shell/haptics";
import { cn } from "@/lib/utils";
import { RefreshIcon } from "@/components/panes/pane-icons";
import { JourneyIcon } from "@/components/shell/icons";
import { SectionLabel, PaneSkeleton, StateCard, PullToRefresh, Badge } from "./parts";

/* ========================================================================= */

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

interface JourneyPayload {
  nodes: JourneyNode[];
  edges: { source: string; target: string }[];
  fetchedAt: string;
}

interface InsightsPayload {
  days: number;
  period: string | null;
  sessions: number | null;
  messages: number | null;
  toolCalls: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  activeTime: string | null;
  avgSession: string | null;
}

/* ========================================================================= */

const SECTION_V = {
  hidden: { opacity: 0, y: 8 },
  show: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.3,
      ease: [0.16, 1, 0.3, 1] as [number, number, number, number],
    },
  },
};

const SKILL_COLOR = "var(--color-accent-bar, #a78bfa)";
const MEMORY_COLOR = "var(--color-info, #7dd3fc)";

/** Seconds-epoch → relative time (journey timestamps are unix seconds). */
function relFromEpoch(sec: number): string {
  const then = sec * 1000;
  if (!Number.isFinite(then)) return "";
  const diff = Date.now() - then;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.round(months / 12)}y ago`;
}

/** "June 2026" month key for grouping. */
function monthKey(sec: number): string {
  const d = new Date(sec * 1000);
  if (Number.isNaN(d.getTime())) return "Unknown";
  return d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

/* ========================================================================= */

export function JourneyPane() {
  const {
    data: journey,
    error,
    loading,
    reload,
  } = usePolling<JourneyPayload>("/api/journey", 60_000);
  // Insights is best-effort: its route 500s when the CLI output isn't
  // machine-readable, so we only render the strip when data is present.
  const { data: insights } = usePolling<InsightsPayload>(
    "/api/insights?days=30",
    60_000,
  );

  const nodes = journey?.nodes ?? [];

  // Sort oldest → newest for the vertical timeline.
  const sorted = useMemo(
    () => [...nodes].sort((a, b) => a.timestamp - b.timestamp),
    [nodes],
  );

  const summary = useMemo(() => {
    const skills = nodes.filter((n) => n.kind === "skill");
    const memories = nodes.filter((n) => n.kind === "memory");
    const mostUsed = skills.reduce<JourneyNode | null>(
      (best, n) => (best == null || n.useCount > best.useCount ? n : best),
      null,
    );
    const newest = nodes.reduce<JourneyNode | null>(
      (best, n) => (best == null || n.timestamp > best.timestamp ? n : best),
      null,
    );
    return {
      totalSkills: skills.length,
      totalMemories: memories.length,
      mostUsed,
      newest,
    };
  }, [nodes]);

  // Group the sorted timeline by month, preserving oldest → newest order.
  const groups = useMemo(() => {
    const out: { key: string; nodes: JourneyNode[] }[] = [];
    for (const n of sorted) {
      const key = monthKey(n.timestamp);
      const last = out[out.length - 1];
      if (last && last.key === key) last.nodes.push(n);
      else out.push({ key, nodes: [n] });
    }
    return out;
  }, [sorted]);

  return (
    <PullToRefresh onRefresh={reload}>
      <div className="px-3 pb-6 lg:mx-auto lg:max-w-[880px]">
        {/* header */}
        <div className="flex items-center gap-2.5 pt-1">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-border text-midground">
            <JourneyIcon width={18} height={18} />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="font-mondwest text-display text-[0.92rem] tracking-[0.04em] text-midground">
              Journey
            </h1>
            <p className="truncate font-mono-ui text-[0.66rem] text-text-tertiary">
              star map · learned skills &amp; memories
            </p>
          </div>
          <button
            type="button"
            aria-label="Refresh"
            onClick={() => {
              haptic(6);
              reload();
            }}
            className="grid h-8 w-8 place-items-center rounded-full text-text-tertiary transition-colors hover:text-midground active:scale-90"
          >
            <span className={loading ? "animate-spin-slow" : ""}>
              <RefreshIcon width={15} height={15} />
            </span>
          </button>
        </div>

        {/* error banner (soft, when we still have data) */}
        {error && journey && (
          <p className="mt-2 px-1 font-mono-ui text-[0.64rem] leading-relaxed text-[var(--color-warning,#ffbd38)]">
            {error}
          </p>
        )}

        {/* body */}
        {loading && !journey ? (
          <div className="mt-4">
            <PaneSkeleton rows={5} />
          </div>
        ) : error && !journey ? (
          <StateCard
            icon={JourneyIcon}
            tone="danger"
            title="Journey unavailable"
            blurb={error ?? "failed to load journey graph"}
          />
        ) : nodes.length === 0 ? (
          <StateCard
            icon={JourneyIcon}
            title="No journey yet"
            blurb="No learned skills or memories recorded. Keep working and the star map fills in."
          />
        ) : (
          <>
            {/* learning & insights strip (best-effort) */}
            {insights && insights.totalTokens != null && (
              <InsightsStrip insights={insights} />
            )}

            {/* summary strip */}
            <motion.div
              variants={SECTION_V}
              initial="hidden"
              animate="show"
              className="mt-4 grid grid-cols-2 gap-2"
            >
              <SummaryCard label="skills learned" value={String(summary.totalSkills)} />
              <SummaryCard label="memories" value={String(summary.totalMemories)} />
              <SummaryCard
                label="most-used skill"
                value={summary.mostUsed?.label ?? "—"}
                sub={
                  summary.mostUsed
                    ? `${summary.mostUsed.useCount}× used`
                    : undefined
                }
              />
              <SummaryCard
                label="newest addition"
                value={summary.newest?.label ?? "—"}
                sub={
                  summary.newest
                    ? relFromEpoch(summary.newest.timestamp)
                    : undefined
                }
              />
            </motion.div>

            {/* constellation scatter (bonus visual) */}
            <motion.div variants={SECTION_V} initial="hidden" animate="show">
              <SectionLabel
                right={
                  <span className="font-mono-ui tabular text-[0.62rem] text-text-tertiary">
                    {nodes.length} nodes
                  </span>
                }
              >
                Constellation
              </SectionLabel>
              <Constellation nodes={nodes} />
            </motion.div>

            {/* vertical timeline, grouped by month */}
            <motion.div variants={SECTION_V} initial="hidden" animate="show">
              <SectionLabel
                right={
                  <span className="font-mono-ui tabular text-[0.62rem] text-text-tertiary">
                    oldest → newest
                  </span>
                }
              >
                Timeline
              </SectionLabel>
              <div className="flex flex-col">
                {groups.map((g) => (
                  <div key={g.key}>
                    <div className="sticky top-0 z-10 -mx-3 bg-[color-mix(in_srgb,var(--background)_86%,transparent)] px-3 py-1.5 backdrop-blur-sm">
                      <span className="font-mono-ui text-[0.58rem] uppercase tracking-[0.14em] text-text-tertiary">
                        {g.key}
                      </span>
                      <span className="ml-2 font-mono-ui tabular text-[0.56rem] text-text-tertiary/70">
                        {g.nodes.length}
                      </span>
                    </div>
                    <ul className="relative ml-1.5 border-l border-border pl-0">
                      {g.nodes.map((n) => (
                        <TimelineRow key={n.id} node={n} />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </motion.div>
          </>
        )}
      </div>
    </PullToRefresh>
  );
}

/* ========================================================================= */

function SummaryCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-[var(--radius-md)] border border-border bg-card px-3 py-2.5">
      <span className="block font-mono-ui text-[0.54rem] uppercase tracking-[0.12em] text-text-tertiary">
        {label}
      </span>
      <span className="mt-1.5 block truncate font-mono-ui text-[0.92rem] leading-tight text-midground">
        {value}
      </span>
      {sub && (
        <span className="mt-0.5 block truncate font-mono-ui tabular text-[0.58rem] text-text-tertiary">
          {sub}
        </span>
      )}
    </div>
  );
}

/* ========================================================================= */

function InsightsStrip({ insights }: { insights: InsightsPayload }) {
  const cells: { label: string; value: string }[] = [];
  if (insights.totalTokens != null)
    cells.push({ label: "tokens 30d", value: compactNumber(insights.totalTokens) });
  if (insights.sessions != null)
    cells.push({ label: "sessions", value: compactNumber(insights.sessions) });
  if (insights.toolCalls != null)
    cells.push({ label: "tool calls", value: compactNumber(insights.toolCalls) });
  if (insights.activeTime)
    cells.push({ label: "active", value: insights.activeTime });
  if (cells.length === 0) return null;

  return (
    <motion.div variants={SECTION_V} initial="hidden" animate="show">
      <SectionLabel
        right={
          insights.period ? (
            <span className="font-mono-ui text-[0.56rem] text-text-tertiary">
              {insights.period}
            </span>
          ) : undefined
        }
      >
        Learning &amp; Insights
      </SectionLabel>
      <div className="grid grid-cols-4 gap-2">
        {cells.map((c) => (
          <div
            key={c.label}
            className="rounded-[var(--radius-md)] border border-border bg-card px-2 py-2 text-center"
          >
            <span className="block font-mono-ui tabular text-[0.86rem] leading-none text-midground">
              {c.value}
            </span>
            <span className="mt-1 block font-mono-ui text-[0.48rem] uppercase tracking-[0.1em] text-text-tertiary">
              {c.label}
            </span>
          </div>
        ))}
      </div>
    </motion.div>
  );
}

/* ========================================================================= */

function TimelineRow({ node }: { node: JourneyNode }) {
  const isSkill = node.kind === "skill";
  const dotColor = isSkill ? SKILL_COLOR : MEMORY_COLOR;
  return (
    <li className="relative py-2 pl-4">
      {/* node dot on the rail */}
      <span
        className="absolute -left-[5px] top-3.5 h-[9px] w-[9px] rounded-full"
        style={{
          background: dotColor,
          boxShadow: node.pinned ? `0 0 8px ${dotColor}` : "none",
        }}
        aria-hidden
      />
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <Badge tone={isSkill ? "accent" : "muted"}>{node.kind}</Badge>
            {node.pinned && (
              <span
                title="pinned"
                className="font-mono-ui text-[0.6rem] text-[var(--color-warning,#ffbd38)]"
                aria-label="pinned"
              >
                ★
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-[0.8rem] leading-snug text-midground">
            {node.label}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-ui text-[0.58rem] text-text-tertiary">
            {node.category && node.category !== "memory" && (
              <span className="rounded-full border border-border px-1.5 py-[1px] uppercase tracking-[0.08em]">
                {node.category}
              </span>
            )}
            {node.useCount > 0 && (
              <span className="tabular">{node.useCount}× used</span>
            )}
            <span className="tabular">{relFromEpoch(node.timestamp)}</span>
          </div>
        </div>
      </div>
    </li>
  );
}

/* ========================================================================= */

/** Scatter/constellation: x = time (oldest left → newest right), y = category
 *  lane. Pure visual over the SAME real nodes; no synthesized points. */
function Constellation({ nodes }: { nodes: JourneyNode[] }) {
  const { dots, lanes, W, H } = useMemo(() => {
    const W = 320;
    const H = 150;
    const padX = 10;
    const padY = 14;
    const times = nodes.map((n) => n.timestamp);
    const minT = Math.min(...times);
    const maxT = Math.max(...times);
    const span = Math.max(1, maxT - minT);

    // Category lanes on the y axis (stable order by first appearance).
    const laneOrder: string[] = [];
    for (const n of nodes) {
      const lane = n.kind === "memory" ? "memory" : n.category || "other";
      if (!laneOrder.includes(lane)) laneOrder.push(lane);
    }
    const laneIndex = new Map(laneOrder.map((l, i) => [l, i]));
    const laneH =
      laneOrder.length > 1 ? (H - padY * 2) / (laneOrder.length - 1) : 0;

    const dots = nodes.map((n) => {
      const lane = n.kind === "memory" ? "memory" : n.category || "other";
      const x = padX + ((n.timestamp - minT) / span) * (W - padX * 2);
      const li = laneIndex.get(lane) ?? 0;
      const y = laneOrder.length > 1 ? padY + li * laneH : H / 2;
      const r = n.kind === "memory" ? 1.8 : Math.min(4.5, 2 + n.useCount * 0.12);
      return {
        id: n.id,
        x,
        y,
        r,
        color: n.kind === "memory" ? MEMORY_COLOR : SKILL_COLOR,
        pinned: n.pinned,
        label: n.label,
      };
    });

    return { dots, lanes: laneOrder, W, H };
  }, [nodes]);

  return (
    <div className="overflow-hidden rounded-[var(--radius-md)] border border-border bg-card px-2 py-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        className="block"
        role="img"
        aria-label={`Constellation of ${dots.length} nodes across ${lanes.length} categories`}
      >
        {dots.map((d) => (
          <circle
            key={d.id}
            cx={d.x}
            cy={d.y}
            r={d.r}
            fill={d.color}
            opacity={d.pinned ? 1 : 0.72}
            style={
              d.pinned
                ? { filter: `drop-shadow(0 0 3px ${d.color})` }
                : undefined
            }
          >
            <title>{d.label}</title>
          </circle>
        ))}
      </svg>
      <div className="mt-1.5 flex items-center gap-3 px-1 font-mono-ui text-[0.54rem] text-text-tertiary">
        <span className="flex items-center gap-1">
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ background: SKILL_COLOR }}
          />
          skill
        </span>
        <span className="flex items-center gap-1">
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ background: MEMORY_COLOR }}
          />
          memory
        </span>
        <span className="ml-auto tabular">{lanes.length} categories</span>
      </div>
    </div>
  );
}
