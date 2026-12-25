"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Trophy } from "lucide-react";
import { Alert, Card, EmptyState, LoadingState, PageHeader, TableContainer } from "@/components/ui";
import { competitionsApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { type ConnectionStatus, useLiveLeaderboard } from "@/hooks/use-live-leaderboard";
import type { CompetitionPublic } from "@/types/competition";

const STATUS_COPY: Record<ConnectionStatus, { label: string; dot: string }> = {
  connecting: { label: "Connecting…", dot: "bg-ink-muted" },
  live: { label: "Live", dot: "bg-success" },
  reconnecting: { label: "Reconnecting…", dot: "bg-warning" },
  polling: { label: "Updating every 5 s", dot: "bg-warning" },
};

export default function LeaderboardPage() {
  const { id: competitionId } = useParams<{ id: string }>();
  const { user, token } = useAuth();
  const { entries, status, updatedAt, error } = useLiveLeaderboard(competitionId);
  const [comp, setComp] = useState<CompetitionPublic | null>(null);
  const previous = useRef<Map<string, number>>(new Map());
  const [changed, setChanged] = useState<Set<string>>(new Set());

  useEffect(() => {
    competitionsApi.get(competitionId, token).then(setComp).catch(() => undefined);
  }, [competitionId, token]);

  // Briefly highlight rows whose score just changed.
  useEffect(() => {
    if (!entries) return;
    const next = new Set<string>();
    for (const e of entries) {
      const before = previous.current.get(e.username);
      if (before !== undefined && before !== e.total_score) next.add(e.username);
      previous.current.set(e.username, e.total_score);
    }
    if (next.size) {
      setChanged(next);
      const t = window.setTimeout(() => setChanged(new Set()), 2500);
      return () => window.clearTimeout(t);
    }
  }, [entries]);

  const s = STATUS_COPY[status];
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <PageHeader
        className="mb-0"
        eyebrow={comp?.title ?? "Competition"}
        title={
          <span className="flex items-center gap-2">
            <Trophy className="h-6 w-6 text-warning" aria-hidden="true" />
            Leaderboard
          </span>
        }
        actions={
          <p className="flex items-center gap-2 text-sm text-ink-secondary" role="status">
            <span
              className={`h-2 w-2 rounded-full ${s.dot} ${
                status === "live" ? "animate-pulse motion-reduce:animate-none" : ""
              }`}
              aria-hidden="true"
            />
            {s.label}
            {updatedAt && (
              <span className="type-body-sm">Updated {updatedAt.toLocaleTimeString()}</span>
            )}
          </p>
        }
      />
      {error && (
        <Alert variant="danger" className="mt-4">
          {error}
        </Alert>
      )}

      <Card className="mt-6" padding="none">
        {entries === null ? (
          <LoadingState message="Loading standings..." className="py-8" />
        ) : entries.length === 0 ? (
          <EmptyState
            title="No one has started yet"
            description="Standings appear as participants begin."
          />
        ) : (
          <TableContainer className="sm:mx-0 sm:px-0">
            <table className="w-full text-left">
              <caption className="sr-only">
                Ranking by score; ties go to whoever reached the score first
              </caption>
              <thead>
                <tr className="border-b border-line text-xs text-ink-muted">
                  <th scope="col" className="w-16 px-5 py-3 font-semibold">
                    Rank
                  </th>
                  <th scope="col" className="px-5 py-3 font-semibold">
                    Participant
                  </th>
                  <th scope="col" className="w-28 px-5 py-3 text-right font-semibold">
                    Solved
                  </th>
                  <th scope="col" className="w-28 px-5 py-3 text-right font-semibold">
                    Score
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => {
                  const me = user?.username === e.username;
                  return (
                    <tr
                      key={e.username}
                      aria-current={me ? "true" : undefined}
                      className={`border-b border-line transition-colors duration-700 last:border-0 ${
                        changed.has(e.username)
                          ? "bg-success-soft"
                          : me
                            ? "bg-brand-soft/70"
                            : ""
                      }`}
                    >
                      <td className="px-5 py-3 font-mono text-lg font-bold tabular-nums text-ink">
                        {e.rank}
                      </td>
                      <td className="px-5 py-3 text-sm font-medium text-ink">
                        @{e.username}
                        {me && <span className="ml-2 text-xs font-normal text-brand-fg">you</span>}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-sm tabular-nums text-ink-secondary">
                        {e.solved_count}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-lg font-bold tabular-nums text-ink">
                        {e.total_score}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableContainer>
        )}
      </Card>
      <p className="mt-3 type-body-sm">
        Ties go to whoever reached their score first.{" "}
        <Link
          href={`/competition/${competitionId}`}
          className="rounded-sm font-medium text-brand-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
        >
          Back to the competition
        </Link>
      </p>
    </div>
  );
}
