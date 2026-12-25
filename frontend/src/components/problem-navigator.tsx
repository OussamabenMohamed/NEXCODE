"use client";

import React from "react";
import { Check, CircleDot, Clock, Lock } from "lucide-react";
import { Tooltip } from "@/components/tooltip";
import { cn } from "@/lib/cn";
import type { TimelineItem } from "@/types/problem";

type ProblemState = "solved" | "current" | "expired" | "locked";

function stateOf(item: TimelineItem, current?: number): ProblemState {
  if (item.status === "SOLVED") return "solved";
  if (item.status === "EXPIRED") return "expired";
  if (item.status === "UNLOCKED" && item.position === current) return "current";
  return "locked";
}

const STATE_STYLES: Record<ProblemState, string> = {
  solved: "border-success-border bg-success-soft text-success-fg",
  current: "border-brand-600 bg-brand-600 text-white shadow-sm ring-2 ring-brand-soft-border",
  expired: "border-warning-border bg-warning-soft text-warning-fg",
  locked: "border-dashed border-line-strong bg-surface text-ink-muted",
};

function labelFor(item: TimelineItem, state: ProblemState): string {
  const number = item.position + 1;
  switch (state) {
    case "solved":
      return `Problem ${number}: solved, ${item.awarded_points} points`;
    case "current":
      return `Problem ${number}: current problem`;
    case "expired":
      return `Problem ${number}: time ran out`;
    case "locked":
      return `Problem ${number}: locked until the previous problem is accepted`;
  }
}

/**
 * Read-only problem progress. Problems unlock sequentially on the server, so
 * every item is informational and locked/expired problems are never clickable.
 */
export function ProblemNavigator({
  items,
  current,
  showLegend = false,
  className,
}: {
  items: TimelineItem[];
  current?: number;
  showLegend?: boolean;
  className?: string;
}) {
  if (items.length === 0) return null;

  return (
    <div className={className}>
      <ol className="flex flex-wrap items-center gap-1.5" aria-label="Problem progress">
        {items.map((item) => {
          const state = stateOf(item, current);
          const label = labelFor(item, state);
          return (
            <li key={item.position}>
              <Tooltip content={label} side="bottom">
                <span
                  tabIndex={0}
                  aria-label={label}
                  aria-current={state === "current" ? "step" : undefined}
                  className={cn(
                    "inline-flex h-8 min-w-8 cursor-default items-center justify-center gap-1 rounded-lg border px-2 font-mono text-xs font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface",
                    STATE_STYLES[state],
                  )}
                >
                  {state === "solved" && <Check className="h-3 w-3" aria-hidden="true" />}
                  {state === "current" && <CircleDot className="h-3 w-3" aria-hidden="true" />}
                  {state === "expired" && <Clock className="h-3 w-3" aria-hidden="true" />}
                  {state === "locked" && <Lock className="h-3 w-3" aria-hidden="true" />}
                  <span className={state === "expired" ? "line-through" : undefined}>{item.position + 1}</span>
                </span>
              </Tooltip>
            </li>
          );
        })}
      </ol>

      {showLegend && (
        <div
          className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted"
          aria-hidden="true"
        >
          <span className="inline-flex items-center gap-1">
            <Check className="h-3 w-3 text-success-fg" />
            Solved
          </span>
          <span className="inline-flex items-center gap-1">
            <CircleDot className="h-3 w-3 text-brand-fg" />
            Current
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3 text-warning-fg" />
            Time ran out
          </span>
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3 w-3" />
            Locked
          </span>
        </div>
      )}
    </div>
  );
}
