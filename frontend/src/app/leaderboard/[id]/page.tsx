"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Crown,
  ListOrdered,
  Medal,
  RefreshCw,
  Scale,
  Trophy,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Skeleton,
  TableContainer,
  buttonClasses,
  type BadgeVariant,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { COMPETITION_STATUS_DISPLAY } from "@/lib/competition-display";
import { competitionsApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  type ConnectionStatus,
  type LeaderboardEntry,
  useLiveLeaderboard,
} from "@/hooks/use-live-leaderboard";
import type { CompetitionPublic } from "@/types/competition";

const CONNECTION_COPY: Record<ConnectionStatus, { label: string; tone: BadgeVariant }> = {
  connecting: { label: "Connecting…", tone: "neutral" },
  live: { label: "Live updates", tone: "success" },
  reconnecting: { label: "Reconnecting…", tone: "warning" },
  polling: { label: "Polling every 5 s", tone: "warning" },
};

const CHANGE_HIGHLIGHT_MS = 2600;
const PLACE_LABELS: Record<number, string> = {
  1: "1st",
  2: "2nd",
  3: "3rd",
};

interface EntryChange {
  isNew: boolean;
}

type ChangeMap = Record<string, EntryChange>;

function formatSyncTime(date: Date): string {
  return date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function participantInitial(username: string): string {
  return (username.trim().charAt(0) || "?").toUpperCase();
}

function placeLabel(rank: number): string {
  return PLACE_LABELS[rank] ?? `#${rank}`;
}

function rankPillClasses(rank: number): string {
  if (rank === 1) return "border-warning-border bg-warning-soft text-warning-fg";
  if (rank === 2) return "border-line-strong bg-surface-muted text-ink-secondary";
  if (rank === 3) return "border-warning-border/70 bg-warning-soft/60 text-warning-fg";
  return "border-line bg-surface-muted/60 text-ink-secondary";
}

function rowStateClasses(change: EntryChange | undefined, isCurrentUser: boolean): string {
  if (change) return "bg-success-soft duration-700";
  if (isCurrentUser) return "bg-brand-soft/70 duration-500";
  return "hover:bg-surface-muted/40";
}

/* -------------------------------------------------------------------------- */
/*  Connection + synchronization status                                       */
/* -------------------------------------------------------------------------- */

function ConnectionIndicator({
  status,
  updatedAt,
  error,
  hasSnapshot,
}: {
  status: ConnectionStatus;
  updatedAt: Date | null;
  error: string | null;
  hasSnapshot: boolean;
}) {
  const meta = error
    ? {
        label: hasSnapshot ? "Refresh failed" : "Standings unavailable",
        tone: "warning" as BadgeVariant,
      }
    : CONNECTION_COPY[status];

  const statusIcon = error ? (
    <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
  ) : status === "live" ? (
    <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
  ) : (
    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
  );

  let syncFallback = "Fetching latest standings…";
  if (error) {
    syncFallback = "No standings snapshot received yet";
  } else if (status === "live") {
    syncFallback = "Waiting for the first snapshot…";
  } else if (status === "reconnecting") {
    syncFallback = "Polling fallback active";
  } else if (status === "polling") {
    syncFallback = "Waiting for the next standings poll…";
  }

  return (
    <div className="flex flex-col gap-1.5 sm:items-end">
      <span role="status" aria-live="polite">
        <Badge variant={meta.tone}>
          {statusIcon}
          {meta.label}
        </Badge>
      </span>
      <p className="type-body-sm">
        {updatedAt ? (
          <>
            Last synced{" "}
            <time dateTime={updatedAt.toISOString()}>{formatSyncTime(updatedAt)}</time>
          </>
        ) : (
          syncFallback
        )}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Personal position                                                         */
/* -------------------------------------------------------------------------- */

function PersonalRankBanner({
  username,
  entry,
  totalEntries,
  competitionId,
  change,
  onLocate,
}: {
  username: string;
  entry: LeaderboardEntry | null;
  totalEntries: number;
  competitionId: string;
  change?: EntryChange;
  onLocate: () => void;
}) {
  const initial = participantInitial(username);

  if (!entry) {
    return (
      <Card tone="brand" className="mb-6" padding="sm">
        <section
          aria-labelledby="your-position-title"
          className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-base font-bold text-white shadow-sm"
            >
              {initial}
            </span>
            <div className="min-w-0">
              <p id="your-position-title" className="type-label text-brand-fg">
                Your position
              </p>
              <h2 className="mt-0.5 break-all font-mono text-base font-bold text-ink">
                @{username}
              </h2>
              <p className="mt-1 max-w-xl text-xs leading-relaxed text-ink-secondary">
                You aren&apos;t in these standings yet. Participants appear here after starting a
                session in this competition.
              </p>
            </div>
          </div>
          <Link
            href={`/competition/${competitionId}`}
            className={buttonClasses({
              variant: "secondary",
              size: "sm",
              className: "w-full shrink-0 sm:w-auto",
            })}
          >
            View competition
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>
      </Card>
    );
  }

  const onPodium = entry.rank >= 1 && entry.rank <= 3;

  return (
    <Card
      tone="brand"
      className={cn("mb-6 transition duration-700", change && "ring-2 ring-success-border/80")}
      padding="sm"
    >
      <section
        aria-labelledby="your-position-title"
        className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-base font-bold text-white shadow-sm"
          >
            {initial}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p id="your-position-title" className="type-label text-brand-fg">
                Your position
              </p>
              {change && (
                <Badge variant="success">{change.isNew ? "New" : "Updated"}</Badge>
              )}
            </div>
            <h2 className="mt-0.5 break-all font-mono text-base font-bold text-ink">
              @{entry.username}
            </h2>
            <p className="mt-0.5 text-xs text-ink-secondary">
              {onPodium
                ? "You're on the podium."
                : "Your row is highlighted in the full standings below."}
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-2 sm:gap-3">
          <div className="rounded-xl border border-brand-soft-border/70 bg-surface/70 px-3 py-2 text-center sm:px-4">
            <dt className="type-label">Rank</dt>
            <dd className="mt-0.5">
              <span className="block font-mono text-lg font-bold tabular-nums text-ink">
                #{entry.rank}
              </span>
              <span className="block text-[11px] text-ink-muted">of {totalEntries}</span>
            </dd>
          </div>
          <div className="rounded-xl border border-brand-soft-border/70 bg-surface/70 px-3 py-2 text-center sm:px-4">
            <dt className="type-label">Score</dt>
            <dd className="mt-0.5">
              <span className="block font-mono text-lg font-bold tabular-nums text-ink">
                {entry.total_score}
              </span>
              <span className="block text-[11px] text-ink-muted">points</span>
            </dd>
          </div>
          <div className="rounded-xl border border-brand-soft-border/70 bg-surface/70 px-3 py-2 text-center sm:px-4">
            <dt className="type-label">Solved</dt>
            <dd className="mt-0.5">
              <span className="block font-mono text-lg font-bold tabular-nums text-ink">
                {entry.solved_count}
              </span>
              <span className="block text-[11px] text-ink-muted">
                {entry.solved_count === 1 ? "problem" : "problems"}
              </span>
            </dd>
          </div>
        </dl>

        <Button variant="secondary" size="sm" onClick={onLocate} className="w-full lg:w-auto">
          <ListOrdered className="h-4 w-4" aria-hidden="true" />
          Find my row
        </Button>
      </section>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/*  Top-three podium                                                          */
/* -------------------------------------------------------------------------- */

function PodiumCard({
  entry,
  totalEntries,
  isCurrentUser,
  change,
  className,
}: {
  entry: LeaderboardEntry;
  totalEntries: number;
  isCurrentUser: boolean;
  change?: EntryChange;
  className?: string;
}) {
  const place = placeLabel(entry.rank);
  const isFirst = entry.rank === 1;
  const isSecond = entry.rank === 2;

  const surface = isFirst
    ? "border-warning-border bg-gradient-to-b from-warning-soft/80 to-surface"
    : isSecond
      ? "border-line-strong bg-gradient-to-b from-surface-muted to-surface"
      : "border-warning-border/60 bg-gradient-to-b from-warning-soft/35 to-surface";

  const medalTone = isFirst
    ? "border-warning-border bg-warning-soft text-warning-fg"
    : isSecond
      ? "border-line-strong bg-surface-muted text-ink-secondary"
      : "border-warning-border/70 bg-warning-soft/60 text-warning-fg";

  const PlaceIcon = isFirst ? Crown : Medal;
  const headingId = `podium-place-${entry.rank}`;

  return (
    <article
      aria-labelledby={headingId}
      data-podium-rank={entry.rank}
      className={cn(
        "relative flex flex-col overflow-hidden rounded-2xl border p-5 shadow-card transition duration-700",
        surface,
        change && "ring-2 ring-success-border/80",
        className,
      )}
    >
      {isFirst && (
        <span
          className="absolute inset-x-8 top-0 h-1 rounded-b-full bg-warning"
          aria-hidden="true"
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",
            medalTone,
          )}
        >
          <PlaceIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {place} place
        </span>
        <span className="flex flex-wrap items-center gap-1.5">
          {isCurrentUser && <Badge variant="brand">You</Badge>}
          {change && <Badge variant="success">{change.isNew ? "New" : "Updated"}</Badge>}
        </span>
      </div>

      <div className="flex flex-1 flex-col items-center pt-4 text-center">
        <span
          aria-hidden="true"
          className={cn(
            "flex h-16 w-16 items-center justify-center rounded-2xl border text-xl font-bold shadow-sm",
            medalTone,
          )}
        >
          {participantInitial(entry.username)}
        </span>
        <h3
          id={headingId}
          className="mt-3 max-w-full break-all font-mono text-base font-bold text-ink"
        >
          @{entry.username}
        </h3>
        <p className="mt-1 text-xs text-ink-muted">
          Ranked {place} of {totalEntries}
        </p>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-line/80 pt-4">
        <div className="rounded-xl bg-surface/60 px-2 py-2 text-center">
          <dt className="type-label">Score</dt>
          <dd className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-ink">
            {entry.total_score}
          </dd>
        </div>
        <div className="rounded-xl bg-surface/60 px-2 py-2 text-center">
          <dt className="type-label">Solved</dt>
          <dd className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-ink">
            {entry.solved_count}
          </dd>
        </div>
      </dl>
    </article>
  );
}

function Podium({
  entries,
  totalEntries,
  currentUsername,
  changes,
}: {
  entries: LeaderboardEntry[];
  totalEntries: number;
  currentUsername: string | null;
  changes: ChangeMap;
}) {
  if (entries.length === 0) return null;

  const podiumSize = entries.length;
  const gridClasses =
    podiumSize === 1
      ? "mx-auto grid max-w-sm grid-cols-1 gap-4"
      : podiumSize === 2
        ? "mx-auto grid max-w-2xl grid-cols-1 gap-4 md:grid-cols-2 md:items-end"
        : "grid grid-cols-1 gap-4 md:grid-cols-3 md:items-end";

  const summary =
    totalEntries > 3
      ? `Top ${podiumSize} of ${totalEntries} participants`
      : `${totalEntries} ${totalEntries === 1 ? "participant" : "participants"} on the board`;

  const layoutClasses = (entry: LeaderboardEntry): string => {
    const parts: string[] = [];
    if (podiumSize === 3) {
      if (entry.rank === 2) parts.push("md:order-1");
      else if (entry.rank === 1) parts.push("md:order-2");
      else parts.push("md:order-3");
    }
    if (podiumSize >= 2) {
      if (entry.rank === 1) parts.push("md:mb-10");
      else if (entry.rank === 2) parts.push("md:mb-5");
    }
    return parts.join(" ");
  };

  return (
    <section aria-labelledby="podium-title" className="mb-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="type-label">Top performers</p>
          <h2 id="podium-title" className="mt-0.5 flex items-center gap-2 type-section-title">
            <Crown className="h-5 w-5 text-warning" aria-hidden="true" />
            Podium
          </h2>
        </div>
        <p className="type-body-sm">{summary}</p>
      </div>

      <div className={gridClasses}>
        {entries.map((entry) => (
          <PodiumCard
            key={entry.username}
            entry={entry}
            totalEntries={totalEntries}
            isCurrentUser={currentUsername === entry.username}
            change={changes[entry.username]}
            className={layoutClasses(entry)}
          />
        ))}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  Ranking table                                                             */
/* -------------------------------------------------------------------------- */

function ChangeBadge({ change }: { change?: EntryChange }) {
  if (!change) return null;
  return <Badge variant="success">{change.isNew ? "New" : "Updated"}</Badge>;
}

function StandingsTable({
  entries,
  currentUsername,
  changes,
}: {
  entries: LeaderboardEntry[];
  currentUsername: string | null;
  changes: ChangeMap;
}) {
  const total = entries.length;

  return (
    <section aria-labelledby="standings-title">
      <Card padding="none" className="overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-fg"
            >
              <ListOrdered className="h-4 w-4" />
            </span>
            <div>
              <h2 id="standings-title" className="type-section-title">
                Ranking table
              </h2>
              <p className="mt-0.5 type-body-sm">
                {total} {total === 1 ? "participant" : "participants"} ranked
              </p>
            </div>
          </div>
          <p className="type-body-sm">Ordered by score, then earliest to reach it</p>
        </header>

        <div className="hidden md:block">
          <TableContainer>
            <table className="w-full text-left">
              <caption className="sr-only">
                Full standings ordered by total score. Ties are broken by whoever reached the final
                score first.
              </caption>
              <thead>
                <tr className="border-b border-line bg-surface-muted/50 text-xs text-ink-muted">
                  <th scope="col" className="w-20 px-5 py-3 font-semibold">
                    Rank
                  </th>
                  <th scope="col" className="px-5 py-3 font-semibold">
                    Participant
                  </th>
                  <th scope="col" className="w-28 px-5 py-3 text-right font-semibold">
                    Solved
                  </th>
                  <th scope="col" className="w-32 px-5 py-3 text-right font-semibold">
                    Score
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => {
                  const me = currentUsername === entry.username;
                  const change = changes[entry.username];
                  return (
                    <tr
                      key={entry.username}
                      data-leaderboard-own={me ? "true" : undefined}
                      tabIndex={me ? -1 : undefined}
                      aria-current={me ? "true" : undefined}
                      className={cn(
                        "border-b border-line transition-colors last:border-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
                        rowStateClasses(change, me),
                      )}
                    >
                      <td className="px-5 py-3.5 align-middle">
                        <span
                          className={cn(
                            "inline-flex min-w-11 items-center justify-center gap-1 rounded-lg border px-2 py-1 font-mono text-sm font-bold tabular-nums",
                            rankPillClasses(entry.rank),
                          )}
                        >
                          {entry.rank <= 3 && (
                            <Medal className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {entry.rank}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 align-middle">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              "break-all font-mono text-sm font-semibold",
                              me ? "text-brand-fg" : "text-ink",
                            )}
                          >
                            @{entry.username}
                          </span>
                          {me && <Badge variant="brand">You</Badge>}
                          <ChangeBadge change={change} />
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right align-middle">
                        <span className="inline-flex min-w-7 justify-center rounded-md bg-surface-muted px-2 py-0.5 font-mono text-sm font-semibold tabular-nums text-ink-secondary">
                          {entry.solved_count}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right align-middle font-mono text-base font-bold tabular-nums text-ink">
                        {entry.total_score}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableContainer>
        </div>

        <ul className="divide-y divide-line md:hidden">
          {entries.map((entry) => {
            const me = currentUsername === entry.username;
            const change = changes[entry.username];
            return (
              <li
                key={entry.username}
                data-leaderboard-own={me ? "true" : undefined}
                tabIndex={me ? -1 : undefined}
                aria-current={me ? "true" : undefined}
                className={cn(
                  "px-4 py-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
                  rowStateClasses(change, me),
                )}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      "flex w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-1.5",
                      rankPillClasses(entry.rank),
                    )}
                  >
                    {entry.rank <= 3 && (
                      <Medal className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span className="font-mono text-sm font-bold leading-none tabular-nums">
                      <span className="sr-only">Rank </span>
                      {entry.rank}
                    </span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          "break-all font-mono text-sm font-semibold",
                          me ? "text-brand-fg" : "text-ink",
                        )}
                      >
                        @{entry.username}
                      </span>
                      {me && <Badge variant="brand">You</Badge>}
                      <ChangeBadge change={change} />
                    </div>
                    <dl className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
                      <div className="flex items-center gap-1.5">
                        <dt className="text-ink-muted">Score</dt>
                        <dd className="font-mono text-sm font-bold tabular-nums text-ink">
                          {entry.total_score}
                        </dd>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <dt className="text-ink-muted">Solved</dt>
                        <dd className="font-mono text-sm font-semibold tabular-nums text-ink-secondary">
                          {entry.solved_count}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  Loading / empty / error states                                            */
/* -------------------------------------------------------------------------- */

function LeaderboardSkeleton({ showPersonal }: { showPersonal: boolean }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading live standings…</span>
      <div aria-hidden="true">
        {showPersonal && (
          <Card tone="brand" className="mb-6" padding="sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-3">
                <Skeleton className="h-12 w-12 rounded-2xl" />
                <div className="space-y-2">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-5 w-32" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                {[0, 1, 2].map((item) => (
                  <Skeleton key={item} className="h-16 w-20 rounded-xl sm:w-24" />
                ))}
              </div>
            </div>
          </Card>
        )}

        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-2 h-6 w-32" />
          </div>
          <Skeleton className="h-3 w-40" />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:items-end">
          {[1, 2, 3].map((rank) => (
            <Card
              key={rank}
              padding="none"
              className={cn(
                "p-5",
                rank === 1 && "md:order-2 md:mb-10",
                rank === 2 && "md:order-1 md:mb-5",
                rank === 3 && "md:order-3",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-6 w-24 rounded-full" />
                <Skeleton className="h-5 w-10 rounded-full" />
              </div>
              <div className="flex flex-col items-center pt-4">
                <Skeleton className="h-16 w-16 rounded-2xl" />
                <Skeleton className="mt-3 h-4 w-28 max-w-full" />
                <Skeleton className="mt-2 h-3 w-20" />
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4">
                <div className="rounded-xl bg-surface-muted/30 px-2 py-2">
                  <Skeleton className="mx-auto h-3 w-10" />
                  <Skeleton className="mx-auto mt-2 h-7 w-14" />
                </div>
                <div className="rounded-xl bg-surface-muted/30 px-2 py-2">
                  <Skeleton className="mx-auto h-3 w-10" />
                  <Skeleton className="mx-auto mt-2 h-7 w-10" />
                </div>
              </div>
            </Card>
          ))}
        </div>

        <Card padding="none" className="mt-6 overflow-hidden">
          <div className="flex items-center gap-2.5 border-b border-line px-5 py-4">
            <Skeleton className="h-9 w-9 rounded-xl" />
            <div className="space-y-1.5">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
          <div className="divide-y divide-line">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="flex items-center gap-3 px-4 py-4 sm:px-5">
                <Skeleton className="h-8 w-11 shrink-0 rounded-lg" />
                <Skeleton className="h-4 min-w-0 max-w-[14rem] flex-1" />
                <Skeleton className="ml-auto h-6 w-12 shrink-0 rounded-md" />
                <Skeleton className="h-5 w-12 shrink-0" />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function errorDetail(message: string): string {
  // The hook's generic message mentions retrying, which is only accurate while polling is active.
  return message === "Standings couldn't be loaded. Retrying…"
    ? "The latest standings couldn't be fetched."
    : message;
}

function StandingsErrorState({
  message,
  competitionId,
}: {
  message: string;
  competitionId: string;
}) {
  return (
    <Card padding="none">
      <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
        <div role="alert" className="flex flex-col items-center">
          <span
            aria-hidden="true"
            className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-warning-soft text-warning-fg"
          >
            <WifiOff className="h-5 w-5" />
          </span>
          <h2 className="type-card-title">Unable to show standings</h2>
          <p className="mt-1 max-w-md type-body-sm">{errorDetail(message)}</p>
          <p className="mt-1 max-w-md type-body-sm">
            Check that the competition is published, or try refreshing the page.
          </p>
        </div>
        <Link
          href={`/competition/${competitionId}`}
          className={buttonClasses({ variant: "secondary", size: "sm", className: "mt-4" })}
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to the competition
        </Link>
      </div>
    </Card>
  );
}

function EmptyStandings({ competitionId }: { competitionId: string }) {
  return (
    <Card padding="none">
      <EmptyState
        icon={<Users className="h-5 w-5" aria-hidden="true" />}
        title="No one has started yet"
        description="Standings will appear here as participants start this competition. Ranks and scores update automatically."
        action={
          <Link
            href={`/competition/${competitionId}`}
            className={buttonClasses({ variant: "secondary", size: "sm" })}
          >
            View competition
          </Link>
        }
      />
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/*  Tie-break explanation + footer                                            */
/* -------------------------------------------------------------------------- */

function TieBreakInfo() {
  return (
    <section aria-labelledby="tiebreak-title" className="mt-6">
      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-fg"
            >
              <Scale className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 id="tiebreak-title" className="type-section-title">
                How rankings and ties work
              </h2>
              <p className="mt-1 max-w-2xl type-body">
                Participants are ranked by total score, highest first. If participants have the
                same total score, whoever reached that final score earlier ranks higher.
              </p>
              <p className="mt-1.5 max-w-2xl type-body-sm">
                Scores and tie-breaks are calculated and sorted by the server; this page only
                displays the resulting standings.
              </p>
            </div>
          </div>
          <Link
            href="/rules"
            className={buttonClasses({
              variant: "secondary",
              size: "sm",
              className: "w-full shrink-0 sm:w-auto",
            })}
          >
            Read the rules
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </Card>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  Page                                                                      */
/* -------------------------------------------------------------------------- */

export default function LeaderboardPage() {
  const { id: competitionId } = useParams<{ id: string }>();
  return <LeaderboardView key={competitionId} competitionId={competitionId} />;
}

function LeaderboardView({ competitionId }: { competitionId: string }) {
  const { user, token } = useAuth();
  const { entries, status, updatedAt, error } = useLiveLeaderboard(competitionId);
  const [comp, setComp] = useState<CompetitionPublic | null>(null);

  const [changes, setChanges] = useState<ChangeMap>({});
  const [changeAnnouncement, setChangeAnnouncement] = useState("");
  const previousEntries = useRef<Map<string, LeaderboardEntry> | null>(null);
  const changesTimer = useRef<number | undefined>(undefined);

  const currentUsername = user?.username ?? null;

  useEffect(() => {
    let cancelled = false;
    void competitionsApi
      .get(competitionId, token)
      .then((data) => {
        if (!cancelled) setComp(data);
      })
      .catch(() => {
        /* The standings still render; the eyebrow falls back to a generic label. */
      });
    return () => {
      cancelled = true;
    };
  }, [competitionId, token]);

  // Compare consecutive real snapshots to highlight the rows whose standing changed.
  useEffect(() => {
    if (!entries) return;

    const snapshot = new Map(entries.map((entry) => [entry.username, entry]));
    const previous = previousEntries.current;

    if (previous) {
      const nextChanges: ChangeMap = {};
      for (const entry of entries) {
        const before = previous.get(entry.username);
        if (!before) {
          nextChanges[entry.username] = { isNew: true };
        } else if (
          before.total_score !== entry.total_score ||
          before.solved_count !== entry.solved_count ||
          before.rank !== entry.rank
        ) {
          nextChanges[entry.username] = { isNew: false };
        }
      }

      const changedCount = Object.keys(nextChanges).length;
      if (changedCount > 0) {
        setChanges(nextChanges);
        setChangeAnnouncement(
          `Standings updated. ${changedCount} ${
            changedCount === 1 ? "participant" : "participants"
          } affected.`,
        );
        if (changesTimer.current !== undefined) {
          window.clearTimeout(changesTimer.current);
        }
        changesTimer.current = window.setTimeout(() => {
          setChanges({});
          changesTimer.current = undefined;
        }, CHANGE_HIGHLIGHT_MS);
      }
    }

    previousEntries.current = snapshot;
  }, [entries]);

  useEffect(() => {
    return () => {
      if (changesTimer.current !== undefined) {
        window.clearTimeout(changesTimer.current);
      }
    };
  }, []);

  const topThree = useMemo(() => (entries ? entries.slice(0, 3) : []), [entries]);
  const ownEntry = useMemo(() => {
    if (!entries || !currentUsername) return null;
    return entries.find((entry) => entry.username === currentUsername) ?? null;
  }, [entries, currentUsername]);

  const ownChange = ownEntry ? changes[ownEntry.username] : undefined;
  const competitionStatus = comp ? COMPETITION_STATUS_DISPLAY[comp.status] : null;
  const staleError = Boolean(error) && entries !== null;

  const locateOwnRow = () => {
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>('[data-leaderboard-own="true"]'),
    );
    const target = candidates.find((node) => node.getClientRects().length > 0);
    if (!target) return;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.focus({ preventScroll: true });
    target.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "center",
    });
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {changeAnnouncement}
      </p>

      <PageHeader
        eyebrow={
          <span className="flex max-w-full flex-wrap items-center gap-2">
            <span className="min-w-0 break-words type-label">
              {comp?.title ?? "Competition"}
            </span>
            {competitionStatus && (
              <Badge variant={competitionStatus.tone}>{competitionStatus.label}</Badge>
            )}
          </span>
        }
        title={
          <span className="flex items-center gap-2">
            <Trophy className="h-6 w-6 shrink-0 text-warning" aria-hidden="true" />
            Leaderboard
          </span>
        }
        description="Current standings ranked by total score. Ties go to whoever reached that final score first."
        actions={
          <ConnectionIndicator
            status={status}
            updatedAt={updatedAt}
            error={error}
            hasSnapshot={entries !== null}
          />
        }
      />

      {staleError && (
        <Alert variant="warning" className="mb-6" title="Live updates interrupted">
          {error} Showing the last standings received.
        </Alert>
      )}

      {entries === null && !error ? (
        <LeaderboardSkeleton showPersonal={Boolean(user)} />
      ) : entries === null && error ? (
        <StandingsErrorState message={error} competitionId={competitionId} />
      ) : entries !== null && entries.length === 0 ? (
        <EmptyStandings competitionId={competitionId} />
      ) : entries !== null ? (
        <>
          {currentUsername && (
            <PersonalRankBanner
              username={currentUsername}
              entry={ownEntry}
              totalEntries={entries.length}
              competitionId={competitionId}
              change={ownChange}
              onLocate={locateOwnRow}
            />
          )}
          <Podium
            entries={topThree}
            totalEntries={entries.length}
            currentUsername={currentUsername}
            changes={changes}
          />
          <StandingsTable
            entries={entries}
            currentUsername={currentUsername}
            changes={changes}
          />
        </>
      ) : null}

      <TieBreakInfo />

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/competition/${competitionId}`}
          className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-brand-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to the competition
        </Link>
      </div>
    </div>
  );
}
