"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Alert, Card, EmptyState, LoadingState } from "@/components/ui";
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
      <Link
        href={`/competition/${competitionId}`}
        className="rounded-sm text-sm font-medium text-brand-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        Back to the competition
      </Link>
      <h1 className="mt-2 type-page-title">My submissions</h1>
      <p className="mt-1 type-body">Newest first. Select one to see its code and result.</p>
      {error && (
        <Alert variant="danger" className="mt-4">
          {error}
        </Alert>
      )}

      <Card className="mt-6" padding="none">
        {items === null ? (
          <LoadingState message="Loading submissions..." className="py-8" />
        ) : items.length === 0 ? (
          <EmptyState
            title="No submissions yet"
            description="Your attempts will appear here after you press Submit."
          />
        ) : (
          <ul className="divide-y divide-line">
            {items.map((sub) => (
              <li key={sub.id}>
                <button
                  type="button"
                  onClick={() => view(sub)}
                  aria-expanded={open?.id === sub.id}
                  className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-left transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
                >
                  <span className="w-20 font-mono text-sm text-ink-muted">
                    Problem {sub.problem_position + 1}
                  </span>
                  <VerdictBadge status={sub.status} />
                  <span className="text-sm text-ink-secondary">
                    {LANGUAGE_BY_ID[sub.language]?.label ?? sub.language}
                  </span>
                  <span className="ml-auto font-mono text-sm tabular-nums text-ink">
                    {sub.status === "ACCEPTED" ? `+${sub.points_awarded}` : ""}
                  </span>
                  <span className="w-20 text-right text-xs text-ink-muted">
                    {new Date(sub.submitted_at).toLocaleTimeString()}
                  </span>
                </button>
                {open?.id === sub.id && (
                  <div className="space-y-3 border-t border-line bg-surface-muted px-5 py-4">
                    <VerdictPanel sub={open} />
                    <pre className="max-h-96 overflow-auto rounded-lg border border-line bg-surface-muted p-3 font-mono text-xs text-ink">
                      {open.source_code}
                    </pre>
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
