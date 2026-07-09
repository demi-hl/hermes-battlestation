"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWorkspace } from "@/components/shell/workspace-context";
import { cn } from "@/lib/utils";
import { NAV, type CenterView } from "./IDELeftRail";
import type { WorkspacesResponse, RepoSummary, Workspace } from "@/lib/workspace-types";

interface ViewItem {
  kind: "view";
  id: CenterView;
  label: string;
}
interface WorkspaceItem {
  kind: "workspace";
  repo: RepoSummary;
  ws: Workspace;
  label: string;
}
interface CommandItem {
  kind: "command";
  name: string;
  desc: string;
  needsInput?: boolean;
  label: string;
}
type Item = ViewItem | WorkspaceItem | CommandItem;

interface LiveCommand {
  name: string;
  desc: string;
  needsInput?: boolean;
}

/**
 * Cmd+K command palette for the IDE shell. Three sections: views (Agent,
 * Kanban, Terminal, …), agent commands (fleet, orchestrate, goal, … — fetched
 * LIVE from /api/commands so new Hermes commands appear automatically), and
 * workspaces (repo · branch). Filter as you type; Enter / click to jump or
 * stage a command into the agent composer. Esc closes.
 */
export function CommandPalette({
  open,
  onClose,
  onView,
}: {
  open: boolean;
  onClose: () => void;
  onView: (v: CenterView) => void;
}) {
  const { setActiveWorkspace } = useWorkspace();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [data, setData] = useState<WorkspacesResponse | null>(null);
  const [commands, setCommands] = useState<LiveCommand[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load workspaces + live command registry when first opened.
  useEffect(() => {
    if (!open || data) return;
    (async () => {
      try {
        const res = await fetch("/api/workspaces", { cache: "no-store" });
        if (res.ok) setData((await res.json()) as WorkspacesResponse);
      } catch {
        /* views still work */
      }
    })();
  }, [open, data]);

  useEffect(() => {
    if (!open || commands.length) return;
    (async () => {
      try {
        const res = await fetch("/api/commands", { cache: "no-store" });
        if (res.ok) {
          const body = (await res.json()) as { data?: LiveCommand[] };
          if (Array.isArray(body.data)) setCommands(body.data);
        }
      } catch {
        /* views + workspaces still work */
      }
    })();
  }, [open, commands.length]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setCursor(0);
      // Focus after the portal paints.
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const views: Item[] = NAV.map((n) => ({ kind: "view", id: n.id, label: n.label }));
    const cmds: Item[] = commands.map((c) => ({
      kind: "command" as const,
      name: c.name,
      desc: c.desc,
      needsInput: c.needsInput,
      label: `/${c.name} — ${c.desc}`,
    }));
    const workspaces: Item[] = (data?.repos ?? []).flatMap((repo) =>
      repo.workspaces.map((ws) => ({
        kind: "workspace" as const,
        repo,
        ws,
        label: `${repo.slug} · ${ws.name}`,
      })),
    );
    const all = [...views, ...cmds, ...workspaces];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((it) => it.label.toLowerCase().includes(q));
  }, [data, commands, query]);

  const pick = useCallback(
    (it: Item) => {
      if (it.kind === "view") {
        onView(it.id);
      } else if (it.kind === "command") {
        // Stage the command in the agent composer, jump to the agent view.
        onView("agent");
        window.dispatchEvent(
          new CustomEvent("battlestation:insert-command", {
            detail: { command: it.name, needsInput: it.needsInput },
          }),
        );
      } else if (it.kind === "workspace") {
        setActiveWorkspace({ repo: it.repo.slug, path: it.ws.path, branch: it.ws.name });
        onView("agent");
      }
      onClose();
    },
    [onView, setActiveWorkspace, onClose],
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const it = items[cursor];
      if (it) pick(it);
    }
  };

  // Keep cursor in range as the filter narrows.
  useEffect(() => {
    setCursor((c) => Math.min(c, Math.max(items.length - 1, 0)));
  }, [items.length]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-[18vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[540px] max-w-[calc(100vw-48px)] overflow-hidden rounded-[var(--radius-md)] border border-border bg-[var(--background-base)]/95 shadow-2xl backdrop-blur-xl">
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCursor(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Jump to view or workspace…"
          className="w-full border-b border-border bg-transparent px-4 py-3 text-[0.9rem] text-text-primary outline-none placeholder:text-text-tertiary"
        />
        <div className="max-h-[46vh] overflow-y-auto py-1 scrollbar-none">
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-[0.74rem] text-text-tertiary">No matches.</p>
          ) : (
            items.map((it, i) => (
              <button
                key={
                  it.kind === "view"
                    ? `v_${it.id}`
                    : it.kind === "command"
                      ? `c_${it.name}`
                      : `w_${it.label}`
                }
                type="button"
                onClick={() => pick(it)}
                onMouseEnter={() => setCursor(i)}
                className={cn(
                  "flex w-full items-center gap-2.5 px-4 py-1.5 text-left text-[0.8rem] transition-colors",
                  i === cursor
                    ? "bg-[color-mix(in_srgb,var(--midground)_10%,transparent)] text-midground"
                    : "text-text-secondary",
                )}
              >
                <span className="font-mono-ui w-[72px] shrink-0 text-[0.58rem] uppercase tracking-wider text-text-tertiary">
                  {it.kind === "view" ? "view" : it.kind === "command" ? "command" : "workspace"}
                </span>
                <span className="min-w-0 flex-1 truncate">{it.label}</span>
              </button>
            ))
          )}
        </div>
        <div className="flex items-center gap-3 border-t border-border px-4 py-1.5 font-mono-ui text-[0.56rem] uppercase tracking-wider text-text-tertiary">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span>esc close</span>
        </div>
      </div>
    </div>
  );
}
