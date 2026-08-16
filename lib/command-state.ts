import type { KanbanTask } from "@/lib/kanban/types";
import type { FleetAgent } from "@/lib/fleet/types";

export type LaneCategory = "productBuild" | "infraOps" | "creativeMedia";
export type LaneStatus = "Active" | "Waiting on DEMI" | "Waiting on external" | "Parked" | "Dead";

export interface LaneCap {
  key: LaneCategory;
  label: string;
  cap: number;
  definition: string;
}

export interface CommandLane {
  name: string;
  category: LaneCategory;
  status: LaneStatus;
  owner: string;
  nextAction: string;
  successGate: string;
  review: string;
}

export interface CommandStateSection {
  key: string;
  label: string;
  detail: string;
}

export const LANE_CAPS = {
  productBuild: 3,
  infraOps: 2,
  creativeMedia: 1,
} as const;

export const LANE_CAP_ROWS: LaneCap[] = [
  {
    key: "productBuild",
    label: "Product/build lanes",
    cap: LANE_CAPS.productBuild,
    definition: "user-facing product, repo, bot, or business surface",
  },
  {
    key: "infraOps",
    label: "Infra/ops lanes",
    cap: LANE_CAPS.infraOps,
    definition: "Hermes, Oracle, fleet, auth, automation, internal tooling",
  },
  {
    key: "creativeMedia",
    label: "Creative/media lanes",
    cap: LANE_CAPS.creativeMedia,
    definition: "video, visual identity, film, content-production craft",
  },
];

export const COMMAND_STATE_SECTIONS: CommandStateSection[] = [
  { key: "active", label: "Active lanes", detail: "inside WIP caps with next action and receipt" },
  { key: "go", label: "Needs DEMI GO", detail: "capital, taste, merge, deploy, arm, or external send" },
  { key: "blocked", label: "Blocked", detail: "waiting on dependency, external, or broken worker" },
  { key: "workers", label: "Workers running", detail: "live Hermes sessions and delegated agents" },
  { key: "shipping", label: "Shipping next", detail: "the next three concrete receipts" },
  { key: "risk", label: "Money/risk alerts", detail: "trading, wallet, auth, deploy, and custody posture" },
  { key: "receipts", label: "Receipts shipped this week", detail: "done cards, PRs, renders, URLs, snapshots" },
];

export const CURRENT_LANES: CommandLane[] = [
  {
    name: "Root",
    category: "productBuild",
    status: "Active",
    owner: "DEMI + Hermes",
    nextAction: "Define the phone-first V1 ship path: claim link, map, merchant claim, public copy",
    successGate: "V1 scope locked with one build card per surface",
    review: "Weekly",
  },
  {
    name: "HL Media",
    category: "productBuild",
    status: "Active",
    owner: "DEMI + LMD + Hermes",
    nextAction: "Keep portal/data/content ops stable and route new media work through board or render lane",
    successGate: "Live portal healthy, current content queue visible, public copy stays education-first",
    review: "Weekly",
  },
  {
    name: "Polymarket Arbitrage Bot",
    category: "productBuild",
    status: "Active",
    owner: "Hermes, DEMI decision gate",
    nextAction: "Decide redeploy-capital vs scanner-only, then either arm with caps or formalize scanner mode",
    successGate: "One explicit decision logged, bot state verified from VPS before any live change",
    review: "Weekly",
  },
  {
    name: "Hermes Battlestation",
    category: "infraOps",
    status: "Active",
    owner: "Hermes",
    nextAction: "Use as command-state dashboard, not everything-state dashboard",
    successGate: "Dashboard shows Active, Needs DEMI GO, Blocked, Workers running, Shipping next, risk alerts",
    review: "Weekly",
  },
  {
    name: "Oracle / Hermes / Fleet Infra",
    category: "infraOps",
    status: "Active",
    owner: "Hermes",
    nextAction: "Keep auth, profile workers, Kanban, fleet routes, and armed-executor walls healthy",
    successGate: "Worker routes verified, auth runway green, no split-brain board/worktree state",
    review: "Weekly",
  },
  {
    name: "Content Factory",
    category: "creativeMedia",
    status: "Active",
    owner: "Hermes + DEMI taste gate",
    nextAction: "Route each asset/video as a discrete render or UGC card",
    successGate: "Finished asset or rendered clip, not draft sprawl",
    review: "Weekly",
  },
  {
    name: "X Content Generator",
    category: "productBuild",
    status: "Parked",
    owner: "Hermes",
    nextAction: "Promote only after one active product/build lane ships or gets parked",
    successGate: "Pipeline produces usable drafts without stealing build bandwidth",
    review: "Next prune",
  },
  {
    name: "Locals Only",
    category: "productBuild",
    status: "Parked",
    owner: "DEMI + Hermes",
    nextAction: "Promote when Root/HL/Polymarket cap has room or mint work becomes time-sensitive",
    successGate: "Clear next public ship or mint operation",
    review: "Next prune",
  },
  {
    name: "Pokemon Agent",
    category: "productBuild",
    status: "Parked",
    owner: "Hermes",
    nextAction: "Promote only for a scoped aesthetic or arbitrage task",
    successGate: "One merged PR or one verified research output",
    review: "Next prune",
  },
  {
    name: "Film NFT",
    category: "creativeMedia",
    status: "Parked",
    owner: "DEMI taste gate",
    nextAction: "Keep analog-only constraint, promote only when collection/drop work starts",
    successGate: "Collection spec or artifact set, no AI-generated film substitutes",
    review: "Next prune",
  },
];

export const NEXT_SHIPS = [
  "Root V1 phone-first scope",
  "Polymarket redeploy vs scanner-only decision",
  "Battlestation command-state dashboard receipt",
];

export const MONEY_RISK_ALERTS = [
  "Polymarket stays scanner-only until explicit arm/caps GO",
  "No production deploy, merge, wallet, external send, or armed action without GO",
  "Oracle custody walls stay prepare-only for hosted public surfaces",
];

export function activeLanes(): CommandLane[] {
  return CURRENT_LANES.filter((lane) => lane.status === "Active");
}

export function parkedLanes(): CommandLane[] {
  return CURRENT_LANES.filter((lane) => lane.status === "Parked");
}

export function activeCount(category: LaneCategory): number {
  return CURRENT_LANES.filter((lane) => lane.category === category && lane.status === "Active").length;
}

export function capState(): (LaneCap & { active: number; over: boolean })[] {
  return LANE_CAP_ROWS.map((row) => {
    const active = activeCount(row.key);
    return { ...row, active, over: active > row.cap };
  });
}

export function goNeededTasks(tasks: KanbanTask[]): KanbanTask[] {
  return tasks.filter((task) => task.status === "blocked" || /decision|spec|prune|build/i.test(task.title));
}

export function liveWorkerAgents(agents: FleetAgent[]): FleetAgent[] {
  return agents.filter((agent) => agent.lane === "working" || agent.lane === "spawned" || agent.lane === "verifying");
}
