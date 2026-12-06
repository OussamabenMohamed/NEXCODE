import React from "react";
import { Badge } from "@/components/ui";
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
  "SYSTEM ERROR": "neutral",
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
};

export function VerdictBadge({ status }: { status: SubmissionStatus }) {
  return <Badge variant={VARIANT[status]}>{LABEL[status]}</Badge>;
}

export function VerdictPanel({ sub }: { sub: SubmissionPublic }) {
  const done = sub.status !== "PENDING" && sub.status !== "JUDGING";
  return (
    <div role="status" aria-live="polite" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <VerdictBadge status={sub.status} />
        {done && sub.total_tests > 0 && (
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {sub.passed_tests}/{sub.total_tests} tests passed
            {sub.time_ms != null && `, ${sub.time_ms} ms`}
            {sub.memory_kb != null && `, ${Math.round(sub.memory_kb / 1024)} MB`}
          </span>
        )}
        {sub.status === "ACCEPTED" && (
          <span className="ml-auto font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
            +{sub.points_awarded}
          </span>
        )}
      </div>
      {sub.message && <p className="text-sm text-slate-700 dark:text-slate-300">{sub.message}</p>}
      {HINT[sub.status] && <p className="text-xs text-slate-500 dark:text-slate-400">{HINT[sub.status]}</p>}
      {sub.compile_output && (
        <pre className="max-h-48 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-xs text-rose-200">
          {sub.compile_output}
        </pre>
      )}
    </div>
  );
}
