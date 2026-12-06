"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Trophy } from "lucide-react";
import { Card } from "@/components/ui";
import { competitionsApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { type ConnectionStatus, useLiveLeaderboard } from "@/hooks/use-live-leaderboard";
import type { CompetitionPublic } from "@/types/competition";

const STATUS_COPY: Record<ConnectionStatus, { label: string; dot: string }> = {
  connecting: { label: "Connecting…", dot: "bg-slate-400" },
  live: { label: "Live", dot: "bg-emerald-500" },
  reconnecting: { label: "Reconnecting…", dot: "bg-amber-500" },
  polling: { label: "Updating every 5 s", dot: "bg-amber-500" },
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500 dark:text-slate-400">{comp?.title ?? "Competition"}</p>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            <Trophy className="h-6 w-6 text-amber-500" aria-hidden />
            Leaderboard
          </h1>
        </div>
        <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300" role="status">
          <span className={`h-2 w-2 rounded-full ${s.dot} ${status === "live" ? "animate-pulse motion-reduce:animate-none" : ""}`} aria-hidden />
          {s.label}
          {updatedAt && <span className="text-xs text-slate-500">Updated {updatedAt.toLocaleTimeString()}</span>}
        </p>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      <Card className="mt-6 !p-0">
        {entries === null ? (
          <p className="p-6 text-sm text-slate-500">Loading standings…</p>
        ) : entries.length === 0 ? (
          <p className="p-6 text-sm text-slate-500 dark:text-slate-400">No one has started yet. Standings appear as participants begin.</p>
        ) : (
          <table className="w-full text-left">
            <caption className="sr-only">Ranking by score; ties go to whoever reached the score first</caption>
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th scope="col" className="w-16 px-5 py-3 font-medium">Rank</th>
                <th scope="col" className="px-5 py-3 font-medium">Participant</th>
                <th scope="col" className="w-28 px-5 py-3 text-right font-medium">Solved</th>
                <th scope="col" className="w-28 px-5 py-3 text-right font-medium">Score</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => {
                const me = user?.username === e.username;
                return (
                  <tr
                    key={e.username}
                    aria-current={me ? "true" : undefined}
                    className={`border-b border-slate-100 transition-colors duration-700 last:border-0 dark:border-slate-800/70 ${
                      changed.has(e.username)
                        ? "bg-emerald-50 dark:bg-emerald-950/40"
                        : me
                          ? "bg-indigo-50/70 dark:bg-indigo-950/30"
                          : ""
                    }`}
                  >
                    <td className="px-5 py-3 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">{e.rank}</td>
                    <td className="px-5 py-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                      @{e.username}
                      {me && <span className="ml-2 text-xs font-normal text-indigo-600 dark:text-indigo-400">you</span>}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-sm tabular-nums text-slate-600 dark:text-slate-300">{e.solved_count}</td>
                    <td className="px-5 py-3 text-right font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">{e.total_score}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
        Ties go to whoever reached their score first.{" "}
        <Link href={`/competition/${competitionId}`} className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
          Back to the competition
        </Link>
      </p>
    </div>
  );
}
