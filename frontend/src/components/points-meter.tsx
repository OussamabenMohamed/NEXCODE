"use client";

import React from "react";

const STEP_SECONDS = 60;
const STEP_POINTS = 100;

function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Visualises the five-minute decay: one 100-point segment drains per minute.
 * Purely presentational: the server stays the authority on scoring.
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
  const available = expired ? 0 : Math.max(0, maxPoints - STEP_POINTS * minute);
  const nextDropIn = STEP_SECONDS - (elapsed % STEP_SECONDS);
  const remaining = Math.max(0, windowSeconds - elapsed);
  const urgent = !expired && remaining <= 60;

  return (
    <div aria-live="off">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="type-body-sm font-medium">Points if accepted now</p>
          <p
            className={`font-mono text-4xl font-bold tabular-nums tracking-tight ${
              expired
                ? "text-ink-muted"
                : urgent
                  ? "text-danger-fg"
                  : "text-ink"
            }`}
          >
            {available}
          </p>
        </div>
        <div className="text-right">
          <p className="type-body-sm font-medium">Problem time left</p>
          <p
            className={`font-mono text-2xl font-semibold tabular-nums ${
              urgent ? "text-danger-fg" : "text-ink"
            }`}
          >
            {clock(remaining)}
          </p>
        </div>
      </div>

      <div
        className="mt-3 grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}
        role="meter"
        aria-label="Available points"
        aria-valuemin={0}
        aria-valuemax={maxPoints}
        aria-valuenow={available}
      >
        {Array.from({ length: segments }, (_, i) => {
          const fill = expired || i < minute ? 0 : i > minute ? 1 : 1 - (elapsed % STEP_SECONDS) / STEP_SECONDS;
          const tier = maxPoints - STEP_POINTS * i;
          return (
            <div key={i} className="min-w-0">
              <div className="h-2.5 overflow-hidden rounded-full bg-surface-muted">
                <div
                  className={`h-full rounded-full transition-[width] duration-1000 ease-linear motion-reduce:transition-none ${
                    i === minute && !expired
                      ? urgent
                        ? "bg-danger"
                        : "bg-brand-500"
                      : "bg-brand-soft-border"
                  }`}
                  style={{ width: `${fill * 100}%` }}
                />
              </div>
              <p
                className={`mt-1 text-center font-mono text-[11px] tabular-nums ${
                  i === minute && !expired ? "font-semibold text-ink" : "text-ink-muted"
                }`}
              >
                {tier}
              </p>
            </div>
          );
        })}
      </div>
      <p className="mt-1 type-body-sm">
        {expired
          ? "Time is up for this problem. The next one is unlocking."
          : available <= STEP_POINTS
            ? `Last minute: an accepted solution still earns ${available} points.`
            : `Drops to ${available - STEP_POINTS} in ${clock(nextDropIn)}.`}
      </p>
    </div>
  );
}
