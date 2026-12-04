"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Card } from "@/components/ui";
import { VerdictBadge, VerdictPanel } from "@/components/verdict";
import { ApiError, submissionsApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { LANGUAGE_BY_ID } from "@/lib/languages";
import type { SubmissionDetail, SubmissionPublic } from "@/types/submission";

export default function SubmissionHistoryPage() {
  const { id: competitionId } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, token, loading } = useAuth();
  const [items, setItems] = useState<SubmissionPublic[] | null>(null);
  const [open, setOpen] = useState<SubmissionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setItems((await submissionsApi.list(token, competitionId)).items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load your submissions.");
    }
  }, [token, competitionId]);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);
  useEffect(() => {
    void load();
  }, [load]);

  const view = async (sub: SubmissionPublic) => {
    if (!token) return;
    if (open?.id === sub.id) return setOpen(null);
    try {
      setOpen(await submissionsApi.get(token, competitionId, sub.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not open that submission.");
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Link href={`/competition/${competitionId}`} className="text-sm font-medium text-indigo-600 dark:text-indigo-400">
        Back to the competition
      </Link>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">My submissions</h1>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Newest first. Select one to see its code and result.</p>
      {error && <p role="alert" className="mt-4 text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      <Card className="mt-6 !p-0">
        {items === null ? (
          <p className="p-6 text-sm text-slate-500">Loading…</p>
        ) : items.length === 0 ? (
          <p className="p-6 text-sm text-slate-500 dark:text-slate-400">
            No submissions yet. Your attempts will appear here after you press Submit.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((sub) => (
              <li key={sub.id}>
                <button
                  type="button"
                  onClick={() => view(sub)}
                  aria-expanded={open?.id === sub.id}
                  className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <span className="w-20 font-mono text-sm text-slate-500">Problem {sub.problem_position + 1}</span>
                  <VerdictBadge status={sub.status} />
                  <span className="text-sm text-slate-600 dark:text-slate-300">{LANGUAGE_BY_ID[sub.language]?.label ?? sub.language}</span>
                  <span className="ml-auto font-mono text-sm tabular-nums text-slate-900 dark:text-white">
                    {sub.status === "ACCEPTED" ? `+${sub.points_awarded}` : ""}
                  </span>
                  <span className="w-20 text-right text-xs text-slate-500">{new Date(sub.submitted_at).toLocaleTimeString()}</span>
                </button>
                {open?.id === sub.id && (
                  <div className="space-y-3 border-t border-slate-100 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-950/40">
                    <VerdictPanel sub={open} />
                    <pre className="max-h-96 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-xs text-slate-100">{open.source_code}</pre>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
