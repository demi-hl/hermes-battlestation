"use client";

import { useMemo } from "react";
import { motion } from "framer-motion";
import { usePolling } from "@/components/usePolling";
import { PullToRefresh } from "./parts";
import { cn } from "@/lib/utils";
import type { KanbanData, KanbanTask } from "@/lib/kanban/types";
import type { FleetAgent } from "@/lib/fleet/types";
import {
  COMMAND_STATE_SECTIONS,
  CURRENT_LANES,
  MONEY_RISK_ALERTS,
  NEXT_SHIPS,
  activeLanes,
  capState,
  goNeededTasks,
  liveWorkerAgents,
  parkedLanes,
  type CommandLane,
} from "@/lib/command-state";

function statusTone(status: CommandLane["status"]): string {
  switch (status) {
    case "Active":
      return "text-[color:var(--color-success,#2dd4bf)]";
    case "Waiting on DEMI":
      return "text-[color:var(--color-warning,#f5b54a)]";
    case "Waiting on external":
      return "text-[#a78bfa]";
    case "Parked":
      return "text-text-tertiary";
    case "Dead":
      return "text-text-disabled";
  }
}

function SectionCard({
  label,
  detail,
  count,
}: {
  label: string;
  detail: string;
  count?: number;
}) {
  return (
    <div className="rounded-[var(--radius-md)] border border-border bg-card/80 p-3">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mondwest text-display text-[0.74rem] tracking-[0.12em] text-midground">
          {label}
        </span>
        {typeof count === "number" && (
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[color-mix(in_srgb,var(--midground)_13%,transparent)] px-1.5 font-mono-ui text-[0.62rem] text-text-secondary">
            {count}
          </span>
        )}
      </div>
      <p className="mt-1 text-[0.72rem] leading-snug text-text-tertiary">{detail}</p>
    </div>
  );
}

function LaneRow({ lane }: { lane: CommandLane }) {
  return (
    <div className="rounded-[var(--radius-md)] border border-border bg-[color-mix(in_srgb,var(--midground)_3%,transparent)] p-3">
      <div className="flex items-start gap-2">
        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-midground shadow-[0_0_8px_var(--midground)]" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-[0.88rem] font-medium leading-tight text-ink">{lane.name}</h3>
            <span className={cn("font-mono-ui text-[0.58rem] uppercase tracking-[0.13em]", statusTone(lane.status))}>
              {lane.status}
            </span>
          </div>
          <p className="mt-1 text-[0.72rem] leading-snug text-text-secondary">{lane.nextAction}</p>
          <div className="mt-2 grid gap-1 text-[0.62rem] text-text-tertiary sm:grid-cols-2">
            <span>gate: {lane.successGate}</span>
            <span>owner: {lane.owner}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function TaskLine({ task }: { task: KanbanTask }) {
  return (
    <li className="rounded-[var(--radius-md)] border border-border bg-card/70 px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="font-mono-ui text-[0.58rem] text-text-tertiary">{task.id}</span>
        <span className="rounded-full bg-[color-mix(in_srgb,var(--color-warning,#f5b54a)_16%,transparent)] px-1.5 py-0.5 font-mono-ui text-[0.54rem] uppercase tracking-[0.12em] text-[color:var(--color-warning,#f5b54a)]">
          {task.status}
        </span>
      </div>
      <p className="mt-1 text-[0.76rem] leading-snug text-text-secondary">{task.title}</p>
    </li>
  );
}

function WorkerLine({ agent }: { agent: FleetAgent }) {
  return (
    <li className="rounded-[var(--radius-md)] border border-border bg-card/70 px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="h-1.5 w-1.5 rounded-full bg-[color:var(--color-success,#2dd4bf)] shadow-[0_0_8px_var(--color-success,#2dd4bf)]" />
        <span className="truncate text-[0.76rem] text-text-secondary">{agent.objective}</span>
        <span className="ml-auto font-mono-ui text-[0.56rem] uppercase text-text-tertiary">{agent.lane}</span>
      </div>
      <p className="mt-1 truncate font-mono-ui text-[0.58rem] text-text-tertiary">
        {agent.node} · {agent.signal}
      </p>
    </li>
  );
}

export function CommandStatePane() {
  const {
    data: laneBoard,
    loading: laneLoading,
    error: laneError,
    updatedAt: laneUpdatedAt,
    reload: reloadLaneBoard,
  } = usePolling<KanbanData>("/api/kanban?board=lane-governor", 10_000);
  const { data: defaultBoard, reload: reloadDefaultBoard } = usePolling<KanbanData>("/api/kanban", 15_000);
  const { data: agents, reload: reloadAgents } = usePolling<FleetAgent[]>("/api/fleet/agents", 5_000);

  const needsGo = useMemo(() => goNeededTasks(laneBoard?.tasks ?? []), [laneBoard]);
  const defaultBlocked = useMemo(
    () => (defaultBoard?.tasks ?? []).filter((task) => task.status === "blocked" || task.status === "review"),
    [defaultBoard],
  );
  const workers = useMemo(() => liveWorkerAgents(agents ?? []), [agents]);
  const receipts = useMemo(
    () => (defaultBoard?.tasks ?? []).filter((task) => task.status === "done").slice(0, 5),
    [defaultBoard],
  );

  const refresh = () => {
    reloadLaneBoard();
    reloadDefaultBoard();
    reloadAgents();
  };

  return (
    <PullToRefresh onRefresh={refresh}>
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
        className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-3 py-3 sm:px-5 sm:py-5"
      >
        <header className="rounded-[calc(var(--theme-radius)+8px)] border border-border bg-[radial-gradient(circle_at_20%_0%,color-mix(in_srgb,var(--midground)_18%,transparent),transparent_34%),color-mix(in_srgb,var(--surface)_78%,transparent)] p-4 shadow-[var(--shadow-soft)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono-ui text-[0.58rem] uppercase tracking-[0.2em] text-text-tertiary">lane governor</p>
              <h1 className="mt-1 font-mondwest text-display text-[1.35rem] tracking-[0.08em] text-ink sm:text-[1.7rem]">
                Command State
              </h1>
              <p className="mt-2 max-w-2xl text-[0.82rem] leading-relaxed text-text-secondary">
                Active lanes, GO gates, blocked work, workers, shipping receipts, and risk posture only.
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-border bg-card/75 px-3 py-2 text-right font-mono-ui text-[0.58rem] uppercase tracking-[0.12em] text-text-tertiary">
              {laneLoading ? "syncing" : laneError ? "lane board error" : "live"}
              <div className="mt-1 normal-case tracking-normal text-text-disabled">{laneUpdatedAt ?? "no fetch yet"}</div>
            </div>
          </div>
        </header>

        <section className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {COMMAND_STATE_SECTIONS.map((section) => {
            const count =
              section.key === "active"
                ? activeLanes().length
                : section.key === "go"
                  ? needsGo.length
                  : section.key === "blocked"
                    ? defaultBlocked.length
                    : section.key === "workers"
                      ? workers.length
                      : section.key === "receipts"
                        ? receipts.length
                        : undefined;
            return <SectionCard key={section.key} label={section.label} detail={section.detail} count={count} />;
          })}
        </section>

        <section className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(340px,0.8fr)]">
          <div className="flex flex-col gap-4">
            <div className="rounded-[calc(var(--theme-radius)+6px)] border border-border bg-surface/70 p-3">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="font-mondwest text-display text-[0.82rem] tracking-[0.14em] text-midground">Active lanes</h2>
                <span className="font-mono-ui text-[0.58rem] uppercase tracking-[0.14em] text-text-tertiary">
                  capped
                </span>
              </div>
              <div className="grid gap-2 lg:grid-cols-2">
                {activeLanes().map((lane) => <LaneRow key={lane.name} lane={lane} />)}
              </div>
            </div>

            <div className="rounded-[calc(var(--theme-radius)+6px)] border border-border bg-surface/70 p-3">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="font-mondwest text-display text-[0.82rem] tracking-[0.14em] text-midground">Needs DEMI GO</h2>
                <span className="font-mono-ui text-[0.58rem] uppercase tracking-[0.14em] text-text-tertiary">
                  lane-governor board
                </span>
              </div>
              <ul className="grid gap-2 md:grid-cols-2">
                {needsGo.map((task) => <TaskLine key={task.id} task={task} />)}
                {needsGo.length === 0 && <li className="rounded-[var(--radius-md)] border border-dashed border-border/70 p-4 text-center text-[0.72rem] text-text-disabled">no GO gates</li>}
              </ul>
            </div>
          </div>

          <aside className="flex flex-col gap-4">
            <div className="rounded-[calc(var(--theme-radius)+6px)] border border-border bg-surface/70 p-3">
              <h2 className="font-mondwest text-display text-[0.82rem] tracking-[0.14em] text-midground">WIP caps</h2>
              <div className="mt-3 space-y-2">
                {capState().map((cap) => (
                  <div key={cap.key} className="rounded-[var(--radius-md)] border border-border bg-card/70 p-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[0.76rem] text-text-secondary">{cap.label}</span>
                      <span className={cn("font-mono-ui text-[0.68rem]", cap.over ? "text-[color:var(--color-destructive,#f87171)]" : "text-midground")}>
                        {cap.active}/{cap.cap}
                      </span>
                    </div>
                    <p className="mt-1 text-[0.62rem] text-text-tertiary">{cap.definition}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-[calc(var(--theme-radius)+6px)] border border-border bg-surface/70 p-3">
              <h2 className="font-mondwest text-display text-[0.82rem] tracking-[0.14em] text-midground">Shipping next</h2>
              <ol className="mt-3 space-y-2">
                {NEXT_SHIPS.map((ship, i) => (
                  <li key={ship} className="flex gap-2 rounded-[var(--radius-md)] border border-border bg-card/70 p-2.5 text-[0.75rem] text-text-secondary">
                    <span className="font-mono-ui text-text-tertiary">{i + 1}</span>
                    {ship}
                  </li>
                ))}
              </ol>
            </div>

            <div className="rounded-[calc(var(--theme-radius)+6px)] border border-border bg-surface/70 p-3">
              <h2 className="font-mondwest text-display text-[0.82rem] tracking-[0.14em] text-midground">Money/risk alerts</h2>
              <ul className="mt-3 space-y-2">
                {MONEY_RISK_ALERTS.map((alert) => (
                  <li key={alert} className="rounded-[var(--radius-md)] border border-border bg-card/70 p-2.5 text-[0.72rem] leading-snug text-text-secondary">
                    {alert}
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </section>

        <section className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-[calc(var(--theme-radius)+6px)] border border-border bg-surface/70 p-3 lg:col-span-1">
            <h2 className="font-mondwest text-display text-[0.82rem] tracking-[0.14em] text-midground">Workers running</h2>
            <ul className="mt-3 space-y-2">
              {workers.slice(0, 5).map((agent) => <WorkerLine key={agent.id} agent={agent} />)}
              {workers.length === 0 && <li className="rounded-[var(--radius-md)] border border-dashed border-border/70 p-4 text-center text-[0.72rem] text-text-disabled">worker lanes quiet</li>}
            </ul>
          </div>

          <div className="rounded-[calc(var(--theme-radius)+6px)] border border-border bg-surface/70 p-3 lg:col-span-1">
            <h2 className="font-mondwest text-display text-[0.82rem] tracking-[0.14em] text-midground">Blocked</h2>
            <ul className="mt-3 space-y-2">
              {defaultBlocked.slice(0, 5).map((task) => <TaskLine key={task.id} task={task} />)}
              {defaultBlocked.length === 0 && <li className="rounded-[var(--radius-md)] border border-dashed border-border/70 p-4 text-center text-[0.72rem] text-text-disabled">default board clear</li>}
            </ul>
          </div>

          <div className="rounded-[calc(var(--theme-radius)+6px)] border border-border bg-surface/70 p-3 lg:col-span-1">
            <h2 className="font-mondwest text-display text-[0.82rem] tracking-[0.14em] text-midground">Receipts shipped this week</h2>
            <ul className="mt-3 space-y-2">
              {receipts.map((task) => <TaskLine key={task.id} task={task} />)}
              {receipts.length === 0 && <li className="rounded-[var(--radius-md)] border border-dashed border-border/70 p-4 text-center text-[0.72rem] text-text-disabled">no done cards in default board</li>}
            </ul>
          </div>
        </section>

        <section className="rounded-[calc(var(--theme-radius)+6px)] border border-border bg-surface/70 p-3">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-mondwest text-display text-[0.82rem] tracking-[0.14em] text-midground">Parked overflow</h2>
            <span className="font-mono-ui text-[0.58rem] uppercase tracking-[0.14em] text-text-tertiary">
              no worker dispatch
            </span>
          </div>
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
            {parkedLanes().map((lane) => <LaneRow key={lane.name} lane={lane} />)}
          </div>
        </section>
      </motion.div>
    </PullToRefresh>
  );
}
