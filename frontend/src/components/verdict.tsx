import React from "react";
import { Badge, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { SubmissionPublic, SubmissionStatus } from "@/types/submission";

const VARIANT: Record<SubmissionStatus, "neutral" | "brand" | "success" | "warning" | "danger"> = {
  PENDING: "neutral",
  JUDGING: "brand",
  ACCEPTED: "success",
  "WRONG ANSWER": "danger",
  "TIME LIMIT EXCEEDED": "warning",
  "MEMORY LIMIT EXCEEDED": "warning",
  "RUNTIME ERROR": "danger",
  "COMPILATION ERROR": "danger",
  "SYSTEM ERROR": "warning",
};

const LABEL: Record<SubmissionStatus, string> = {
  PENDING: "Waiting",
  JUDGING: "Judging…",
  ACCEPTED: "Accepted",
  "WRONG ANSWER": "Wrong answer",
  "TIME LIMIT EXCEEDED": "Time limit exceeded",
  "MEMORY LIMIT EXCEEDED": "Memory limit exceeded",
  "RUNTIME ERROR": "Runtime error",
  "COMPILATION ERROR": "Compilation error",
  "SYSTEM ERROR": "Judge unavailable",
};

const HINT: Partial<Record<SubmissionStatus, string>> = {
  "WRONG ANSWER": "Your program ran but printed something different. Check edge cases and the exact output format.",
  "TIME LIMIT EXCEEDED": "Your program is too slow for the biggest inputs. Look for a faster approach.",
  "MEMORY LIMIT EXCEEDED": "Your program used too much memory. Avoid storing more than you need.",
  "RUNTIME ERROR": "Your program crashed. Look for division by zero, out-of-range indexes or bad input parsing.",
  "COMPILATION ERROR": "Fix the errors below and submit again.",
  "SYSTEM ERROR": "The judge couldn't complete this attempt. Your code was saved; try submitting again.",
};

export function VerdictBadge({ status }: { status: SubmissionStatus }) {
  return <Badge variant={VARIANT[status]}>{LABEL[status]}</Badge>;
}

export function VerdictPanel({ sub }: { sub: SubmissionPublic }) {
  const inFlight = sub.status === "PENDING" || sub.status === "JUDGING";
  const done = !inFlight;
  const progress =
    sub.total_tests > 0 ? Math.min(100, Math.max(0, Math.round((sub.passed_tests / sub.total_tests) * 100))) : null;

  return (
    <div role="status" aria-live="polite" className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {inFlight && <Spinner size="sm" decorative className="text-brand-fg" />}
        <VerdictBadge status={sub.status} />
        {done && sub.total_tests > 0 && (
          <span className="type-body-sm font-medium text-ink-secondary">
            {sub.passed_tests}/{sub.total_tests} tests passed
            {sub.time_ms != null && ` · ${sub.time_ms} ms`}
            {sub.memory_kb != null && ` · ${Math.round(sub.memory_kb / 1024)} MB`}
          </span>
        )}
        {sub.status === "ACCEPTED" && (
          <span className="ml-auto shrink-0 rounded-lg bg-success-soft px-2 py-0.5 font-mono text-sm font-bold text-success-fg">
            +{sub.points_awarded} pts
          </span>
        )}
      </div>

      {inFlight && (
        <p className="type-body-sm">
          {sub.status === "PENDING"
            ? "Submission received. Waiting for the judge to pick it up…"
            : "Compiling and running your code against the tests…"}
        </p>
      )}

      {done && progress != null && (
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none",
              sub.status === "ACCEPTED" ? "bg-success" : "bg-brand-500",
            )}
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      {sub.message && <p className="text-sm text-ink-secondary">{sub.message}</p>}
      {HINT[sub.status] && <p className="type-body-sm">{HINT[sub.status]}</p>}
      {sub.compile_output && (
        <pre className="max-h-48 overflow-auto rounded-lg border border-danger-border bg-danger-soft p-3 font-mono text-xs text-danger-fg">
          {sub.compile_output}
        </pre>
      )}
    </div>
  );
}

/** Compact list of previous attempts for one problem (newest first). */
export function SubmissionHistoryList({
  items,
  activeId,
  loading = false,
  error = null,
}: {
  items: SubmissionPublic[];
  activeId?: string | null;
  loading?: boolean;
  error?: string | null;
}) {
  if (loading) {
    return (
      <p role="status" className="flex items-center gap-2 type-body-sm">
        <Spinner size="sm" decorative />
        Loading submission history…
      </p>
    );
  }

  if (error && items.length === 0) {
    return <p className="type-body-sm text-danger-fg">{error}</p>;
  }

  if (items.length === 0) {
    return <p className="type-body-sm">No submissions for this problem yet.</p>;
  }

  return (
    <div className="space-y-2">
      {error && <p className="type-body-sm text-danger-fg">{error}</p>}
      <ul className="space-y-1.5">
        {items.map((sub) => {
          const active = sub.id === activeId;
          const inFlight = sub.status === "PENDING" || sub.status === "JUDGING";
          return (
            <li
              key={sub.id}
              className={cn(
                "flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg border px-2.5 py-1.5 text-xs",
                active ? "border-brand-soft-border bg-brand-soft/60" : "border-line bg-surface",
              )}
            >
              <VerdictBadge status={sub.status} />
              <span
                className="font-mono text-[11px] tabular-nums text-ink-muted"
                title={new Date(sub.submitted_at).toLocaleString()}
              >
                {new Date(sub.submitted_at).toLocaleTimeString()}
              </span>
              {!inFlight && sub.total_tests > 0 && (
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  {sub.passed_tests}/{sub.total_tests} tests
                </span>
              )}
              {(sub.status === "ACCEPTED" || active) && (
                <span className="ml-auto flex items-center gap-2">
                  {sub.status === "ACCEPTED" && (
                    <span className="font-mono font-semibold text-success-fg">+{sub.points_awarded}</span>
                  )}
                  {active && <span className="text-[11px] font-medium text-brand-fg">current</span>}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
