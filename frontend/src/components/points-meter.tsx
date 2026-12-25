"use client";

import React from "react";
import { Clock } from "lucide-react";
import { cn } from "@/lib/cn";

const STEP_SECONDS = 60;
const STEP_POINTS = 100;

function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Visualises the five-minute decay: one 100-point segment drains per minute.
 * Purely presentational: the server stays the authority on scoring, and all
 * values derive from the server-aligned elapsed timestamp.
 */
export function PointsMeter({
  elapsedSeconds,
  maxPoints,
  windowSeconds,
}: {
  elapsedSeconds: number;
  maxPoints: number;
  windowSeconds: number;
}) {
  const segments = Math.max(1, Math.min(Math.ceil(maxPoints / STEP_POINTS), Math.ceil(windowSeconds / STEP_SECONDS)));
  const elapsed = Math.max(0, elapsedSeconds);
  const minute = Math.floor(elapsed / STEP_SECONDS);
  const expired = elapsed >= windowSeconds;
  // Mirrors backend scoring: max(0, max_points - 100 * floor(elapsed / 60)) while elapsed < window.
  const available = expired ? 0 : Math.max(0, maxPoints - STEP_POINTS * minute);
  const remaining = Math.max(0, windowSeconds - elapsed);
  const nextStepIn = STEP_SECONDS - (elapsed % STEP_SECONDS);
  // The next decrease is either the next minute step (if it lands before the
  // window closes) or time expiry, where available points drop to zero.
  const nextStepBeforeExpiry = elapsed + nextStepIn < windowSeconds;
  const nextTier = nextStepBeforeExpiry ? Math.max(0, available - STEP_POINTS) : 0;
  const nextDropIn = nextStepBeforeExpiry ? nextStepIn : remaining;
  const warning = !expired && remaining > STEP_SECONDS && remaining <= 120;
  const critical = !expired && remaining <= STEP_SECONDS;

  return (
    <div aria-live="off">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <p className="type-label">Points if accepted now</p>
          <p
            className={cn(
              "font-mono text-2xl font-bold leading-none tabular-nums tracking-tight",
              expired ? "text-ink-muted" : critical ? "text-danger-fg" : warning ? "text-warning-fg" : "text-ink",
            )}
          >
            {available}
          </p>
          <span className="type-body-sm">/ {maxPoints} pts</span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
          <p className="type-label flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Problem time left
          </p>
          {warning && (
            <span className="rounded-full border border-warning-border bg-warning-soft px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-warning-fg">
              Under 2 min
            </span>
          )}
          {critical && (
            <span className="rounded-full border border-danger-border bg-danger-soft px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-danger-fg">
              Final minute
            </span>
          )}
          {expired && (
            <span className="rounded-full border border-line bg-surface-muted px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              Time up
            </span>
          )}
          <p
            className={cn(
              "font-mono text-xl font-semibold leading-none tabular-nums",
              expired ? "text-ink-muted" : critical ? "text-danger-fg" : warning ? "text-warning-fg" : "text-ink",
            )}
          >
            {clock(remaining)}
          </p>
        </div>
      </div>

      <div
        className="mt-2 grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}
        role="meter"
        aria-label="Available points"
        aria-valuemin={0}
        aria-valuemax={maxPoints}
        aria-valuenow={available}
        aria-valuetext={`${available} of ${maxPoints} points available if accepted now`}
      >
        {Array.from({ length: segments }, (_, i) => {
          const fill = expired || i < minute ? 0 : i > minute ? 1 : 1 - (elapsed % STEP_SECONDS) / STEP_SECONDS;
          const tier = Math.max(0, maxPoints - STEP_POINTS * i);
          const isCurrentSegment = i === minute && !expired;
          return (
            <div key={i} className="min-w-0">
              <div className="h-2.5 overflow-hidden rounded-full bg-surface-muted">
                <div
                  className={cn(
                    "h-full rounded-full transition-[width] duration-1000 ease-linear motion-reduce:transition-none",
                    isCurrentSegment
                      ? critical
                        ? "bg-danger"
                        : warning
                          ? "bg-warning"
                          : "bg-brand-500"
                      : "bg-brand-soft-border",
                  )}
                  style={{ width: `${fill * 100}%` }}
                />
              </div>
              <p
                className={cn(
                  "mt-0.5 text-center font-mono text-[10px] leading-none tabular-nums",
                  isCurrentSegment ? "font-semibold text-ink" : "text-ink-muted",
                )}
              >
                {tier}
              </p>
            </div>
          );
        })}
      </div>

      <p
        className={cn(
          "mt-1 text-xs leading-snug",
          critical && "text-danger-fg",
          warning && "text-warning-fg",
          !critical && !warning && "text-ink-muted",
        )}
      >
        {expired
          ? "Time is up for this problem. The workspace will sync the next step automatically."
          : available <= 0
            ? `No points remain for this problem, but an accepted solution still unlocks the next one. Time left ${clock(remaining)}.`
            : `Next decrease: −${available - nextTier} points to ${nextTier} in ${clock(nextDropIn)}.`}
      </p>
    </div>
  );
}
