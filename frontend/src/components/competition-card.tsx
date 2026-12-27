"use client";

import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Lock,
  Play,
  Timer,
  Trophy,
  Users,
} from "lucide-react";
import { Alert, Badge, Button, Card, buttonClasses } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  COMPETITION_STATUS_DISPLAY,
  formatCompetitionDateTime,
  formatDurationMinutes,
  formatProblemWindow,
  isRegistrationOpen,
  registrationBadge,
} from "@/lib/competition-display";
import type { CompetitionPublic } from "@/types/competition";

/**
 * Status + eligibility + registration badges shared by the dashboard cards and
 * the profile competition history. All labels come from real API state.
 */
export function CompetitionBadges({
  competition,
  className,
}: {
  competition: CompetitionPublic;
  className?: string;
}) {
  const statusMeta = COMPETITION_STATUS_DISPLAY[competition.status];
  const reg = competition.my_registration;
  const regBadge = registrationBadge(reg);
  const open = isRegistrationOpen(competition);
  const ended = competition.status === "ENDED";

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <Badge variant={statusMeta.tone} dot={competition.status === "LIVE"}>
        {statusMeta.label}
      </Badge>
      {ended ? (
        <Badge variant="neutral">
          <Lock className="h-3 w-3" aria-hidden="true" />
          Registration closed
        </Badge>
      ) : open && !reg ? (
        <Badge variant="brand">Registration open</Badge>
      ) : null}
      {reg ? (
        <Badge variant={regBadge.tone}>{regBadge.label}</Badge>
      ) : !ended && competition.status !== "DRAFT" ? (
        <Badge variant="neutral">Not registered</Badge>
      ) : null}
      {reg && !reg.is_banned && reg.ai_warnings > 0 && (
        <Badge variant="warning">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          AI warning {reg.ai_warnings}/2
        </Badge>
      )}
    </div>
  );
}

function eligibilityCopy(competition: CompetitionPublic): string {
  const reg = competition.my_registration;
  if (competition.status === "ENDED") {
    return "Registration is closed because this competition has ended.";
  }
  if (competition.status === "DRAFT") {
    return "This competition is not published yet.";
  }
  if (competition.status === "LIVE") {
    if (!reg) return "The contest is live. Register, then start your session when you're ready.";
    if (reg.is_banned) return "You cannot enter this competition because your registration is banned.";
    if (reg.status === "COMPLETED") return "Your session for this competition is complete.";
    if (reg.status === "IN_PROGRESS") {
      return "Your session is in progress. Resume to continue from the server-saved state.";
    }
    return "The contest is live and you're registered. Starting begins your personal timer.";
  }
  if (reg) {
    if (reg.is_banned) return "You cannot enter this competition because your registration is banned.";
    return "You're registered. Starting opens when organizers make the contest live.";
  }
  return "Registration is open. Reserve your spot before the contest begins.";
}

export function CompetitionCard({
  competition,
  busyAction = null,
  anyBusy = false,
  notice,
  error,
  onRegister,
  onStart,
}: {
  competition: CompetitionPublic;
  busyAction?: "register" | "start" | null;
  anyBusy?: boolean;
  notice?: string | null;
  error?: string | null;
  onRegister: (competition: CompetitionPublic) => void;
  onStart: (competition: CompetitionPublic) => void;
}) {
  const reg = competition.my_registration;
  const live = competition.status === "LIVE";
  const ended = competition.status === "ENDED";
  const canRegister = !reg && !ended && competition.status !== "DRAFT";
  const canStart = Boolean(reg && live && !reg.is_banned && reg.status !== "COMPLETED");
  const headingId = `competition-${competition.id}-title`;

  const startLabel =
    reg?.status === "IN_PROGRESS"
      ? busyAction === "start"
        ? "Resuming…"
        : "Resume session"
      : busyAction === "start"
        ? "Starting…"
        : "Start session";

  return (
    <Card padding="none" className="flex h-full flex-col p-5">
      <article id={`competition-${competition.id}`} aria-labelledby={headingId} className="flex h-full flex-col">
        <CompetitionBadges competition={competition} />

        <h3 id={headingId} className="mt-2.5 type-card-title break-words">
          {competition.title}
        </h3>
        <p className="mt-1 line-clamp-3 type-body-sm">{competition.description}</p>

        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4">
          <div className="min-w-0">
            <dt className="flex items-center gap-1.5 type-label">
              <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Starts
            </dt>
            <dd className="mt-1 text-sm font-medium text-ink">{formatCompetitionDateTime(competition.start_time)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="flex items-center gap-1.5 type-label">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Duration
            </dt>
            <dd className="mt-1 text-sm font-medium text-ink">
              {formatDurationMinutes(competition.duration_minutes)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="flex items-center gap-1.5 type-label">
              <Timer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Problem window
            </dt>
            <dd className="mt-1 text-sm font-medium text-ink">
              {formatProblemWindow(competition.problem_duration_seconds)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="flex items-center gap-1.5 type-label">
              <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Participants
            </dt>
            <dd className="mt-1 text-sm font-medium text-ink">
              {competition.registration_count} registered
            </dd>
          </div>
        </dl>

        <p className="mt-4 text-xs leading-relaxed text-ink-muted">{eligibilityCopy(competition)}</p>

        {(notice || error) && (
          <div className="mt-4 space-y-2">
            {notice && <Alert variant="success">{notice}</Alert>}
            {error && <Alert variant="danger">{error}</Alert>}
          </div>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
          {(live || ended) && (
            <Link
              href={`/leaderboard/${competition.id}`}
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
              Leaderboard
            </Link>
          )}

          {canRegister && (
            <Button
              size="sm"
              loading={busyAction === "register"}
              disabled={anyBusy}
              onClick={() => onRegister(competition)}
            >
              {busyAction === "register" ? "Registering…" : "Register"}
            </Button>
          )}

          {canStart && (
            <Button
              size="sm"
              variant="success"
              loading={busyAction === "start"}
              disabled={anyBusy}
              onClick={() => onStart(competition)}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              {startLabel}
            </Button>
          )}

          {reg?.status === "COMPLETED" && !ended && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success-fg">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Session completed
            </span>
          )}

          {reg?.is_banned && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-danger-fg">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Banned from this contest
            </span>
          )}
        </div>
      </article>
    </Card>
  );
}
