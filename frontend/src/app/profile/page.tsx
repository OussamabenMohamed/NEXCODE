"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Award,
  CalendarDays,
  CheckCircle2,
  History,
  Lock,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Trophy,
  User as UserIcon,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  PageHeader,
  Skeleton,
  buttonClasses,
} from "@/components/ui";
import { Input } from "@/components/form";
import { CompetitionBadges } from "@/components/competition-card";
import {
  formatCompetitionDate,
  formatCompetitionDateTime,
} from "@/lib/competition-display";
import { ApiError, competitionsApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/cn";
import type { CompetitionPublic, RegistrationPublic } from "@/types/competition";

interface ParticipationStatsData {
  total: number;
  inProgress: number;
  completed: number;
  warnings: number;
  banned: number;
}

const labelClass = "type-label";

function ParticipationStats({ stats }: { stats: ParticipationStatsData }) {
  const tiles = [
    {
      label: "Registered",
      value: stats.total,
      hint: "Competitions joined",
      icon: CalendarDays,
      tone: "text-brand-fg",
    },
    {
      label: "In progress",
      value: stats.inProgress,
      hint: "Sessions running",
      icon: PlayCircle,
      tone: "text-brand-fg",
    },
    {
      label: "Completed",
      value: stats.completed,
      hint: "Sessions finished",
      icon: CheckCircle2,
      tone: "text-success-fg",
    },
    {
      label: "AI warnings",
      value: stats.warnings,
      hint: stats.warnings > 0 ? "Review your submissions" : "Clean record",
      icon: stats.warnings > 0 ? AlertTriangle : ShieldCheck,
      tone: stats.warnings > 0 ? "text-warning-fg" : "text-success-fg",
    },
  ];

  return (
    <Card>
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <div key={tile.label} className="rounded-xl border border-line bg-surface-muted/40 p-4">
              <dt className="type-label flex items-center gap-1.5">
                <Icon className={cn("h-3.5 w-3.5 shrink-0", tile.tone)} aria-hidden="true" />
                {tile.label}
              </dt>
              <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
                {tile.value}
              </dd>
              <p className="mt-0.5 text-[11px] text-ink-muted">{tile.hint}</p>
            </div>
          );
        })}
      </dl>
    </Card>
  );
}

function ParticipationSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading participation statistics and competition history…</span>
      <div aria-hidden="true">
        <Card>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="rounded-xl border border-line p-4">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="mt-3 h-7 w-12" />
                <Skeleton className="mt-2 h-3 w-24" />
              </div>
            ))}
          </div>
        </Card>
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <Card padding="none" className="lg:col-span-8">
            <div className="border-b border-line px-5 py-4">
              <Skeleton className="h-5 w-40" />
            </div>
            <div className="space-y-4 p-5">
              {[0, 1, 2].map((index) => (
                <div key={index}>
                  <Skeleton className="h-5 w-32 rounded-full" />
                  <Skeleton className="mt-2 h-5 w-1/2" />
                  <Skeleton className="mt-3 h-12 w-full rounded-xl" />
                </div>
              ))}
            </div>
          </Card>
          <Card className="lg:col-span-4">
            <Skeleton className="h-5 w-36" />
            <div className="mt-4 space-y-2.5">
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} className="h-16 w-full rounded-xl" />
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function HistoryRow({
  competition,
  registration,
}: {
  competition: CompetitionPublic;
  registration: RegistrationPublic;
}) {
  const canOpenWorkspace =
    competition.status === "LIVE" && !registration.is_banned && registration.status !== "COMPLETED";
  const canViewLeaderboard = competition.status === "LIVE" || competition.status === "ENDED";

  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <CompetitionBadges competition={competition} />
          <h4 className="mt-2 break-words type-card-title">{competition.title}</h4>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canOpenWorkspace && (
            <Link
              href={`/competition/${competition.id}`}
              className={buttonClasses({ variant: "primary", size: "sm" })}
            >
              Open workspace
            </Link>
          )}
          {canViewLeaderboard && (
            <Link
              href={`/leaderboard/${competition.id}`}
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
              Leaderboard
            </Link>
          )}
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs xl:grid-cols-4">
        <div className="min-w-0">
          <dt className={labelClass}>Registered</dt>
          <dd className="mt-0.5 break-words text-ink-secondary">
            {formatCompetitionDate(registration.registered_at)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className={labelClass}>Session started</dt>
          <dd className="mt-0.5 break-words text-ink-secondary">
            {registration.started_at
              ? formatCompetitionDateTime(registration.started_at)
              : "Not started"}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className={labelClass}>Session ends</dt>
          <dd className="mt-0.5 break-words text-ink-secondary">
            {registration.ends_at ? formatCompetitionDateTime(registration.ends_at) : "Not started"}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className={labelClass}>AI warnings</dt>
          <dd
            className={cn(
              "mt-0.5",
              registration.ai_warnings > 0
                ? "font-semibold text-warning-fg"
                : "text-ink-secondary",
            )}
          >
            {registration.ai_warnings > 0 ? `${registration.ai_warnings} recorded` : "None"}
          </dd>
        </div>
      </dl>

      {competition.status === "LIVE" &&
        !registration.is_banned &&
        registration.status === "REGISTERED" && (
          <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
            This competition is live. Open the workspace to start your timer.
          </p>
        )}

      {registration.is_banned && (
        <Alert variant="danger" className="mt-3" title="Banned from this competition">
          {registration.ban_reason ||
            "Your registration was banned after repeated AI watermark warnings."}
        </Alert>
      )}
    </li>
  );
}

export default function ProfilePage() {
  const router = useRouter();
  const { user, token, loading, updateProfile } = useAuth();
  const userId = user?.id;

  const [fullName, setFullName] = useState("");
  const [university, setUniversity] = useState("");
  const [className, setClassName] = useState("");
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [historyItems, setHistoryItems] = useState<CompetitionPublic[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadParticipation = useCallback(async () => {
    if (!token) return;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await competitionsApi.list(token);
      setHistoryItems(res.items.filter((comp) => Boolean(comp.my_registration)));
    } catch (err) {
      setHistoryError(
        err instanceof ApiError ? err.message : "Failed to load participation history.",
      );
    } finally {
      setHistoryLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    } else if (user) {
      setFullName(user.full_name);
      setUniversity(user.university);
      setClassName(user.class_name);
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (token && userId) {
      void loadParticipation();
    }
  }, [token, userId, loadParticipation]);

  const registrationEntries = useMemo(
    () =>
      (historyItems ?? []).flatMap((competition) =>
        competition.my_registration
          ? [{ competition, registration: competition.my_registration }]
          : [],
      ),
    [historyItems],
  );

  const stats = useMemo<ParticipationStatsData>(() => {
    let inProgress = 0;
    let completed = 0;
    let warnings = 0;
    let banned = 0;
    for (const { registration } of registrationEntries) {
      if (registration.status === "IN_PROGRESS") inProgress += 1;
      if (registration.status === "COMPLETED") completed += 1;
      warnings += registration.ai_warnings;
      if (registration.is_banned) banned += 1;
    }
    return { total: registrationEntries.length, inProgress, completed, warnings, banned };
  }, [registrationEntries]);

  const startedCount = useMemo(
    () =>
      registrationEntries.filter(
        ({ registration }) =>
          Boolean(registration.started_at) ||
          registration.status === "IN_PROGRESS" ||
          registration.status === "COMPLETED",
      ).length,
    [registrationEntries],
  );
  const hasCleanRecord = stats.total > 0 && stats.warnings === 0 && stats.banned === 0;

  const achievements = useMemo(
    () => [
      {
        id: "first-registration",
        title: "First registration",
        description: "Registered for your first NEXCODE competition.",
        icon: Award,
        unlocked: stats.total >= 1,
      },
      {
        id: "timer-started",
        title: "Timer started",
        description: "Started a server-authoritative contest session.",
        icon: PlayCircle,
        unlocked: startedCount >= 1,
      },
      {
        id: "session-completed",
        title: "Session completed",
        description: "Completed a contest session at least once.",
        icon: CheckCircle2,
        unlocked: stats.completed >= 1,
      },
      {
        id: "clean-record",
        title: "Clean integrity record",
        description: "No AI watermark warnings or bans recorded across your registrations.",
        icon: ShieldCheck,
        unlocked: hasCleanRecord,
      },
      {
        id: "multi-contest",
        title: "Multi-contest competitor",
        description: "Registered for two or more competitions.",
        icon: Trophy,
        unlocked: stats.total >= 2,
      },
    ],
    [stats.total, stats.completed, startedCount, hasCleanRecord],
  );
  const earnedCount = achievements.filter((achievement) => achievement.unlocked).length;

  if (loading || !user) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingState message="Loading profile..." />
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMessage(null);
    setError(null);
    try {
      await updateProfile({
        full_name: fullName,
        university,
        class_name: className,
      });
      setStatusMessage("Profile updated successfully.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <PageHeader
        title="Your Profile"
        description="Manage your participant details, review competition history, and track your milestones."
        actions={
          <Link
            href="/dashboard"
            className={buttonClasses({ variant: "secondary", size: "md" })}
          >
            Dashboard
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <div className="flex flex-wrap items-start gap-4">
            <div
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand-fg"
              aria-hidden="true"
            >
              <UserIcon className="h-7 w-7" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="brand">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {user.role}
                </Badge>
                <Badge variant={user.is_active ? "success" : "danger"} dot>
                  {user.is_active ? "Active" : "Deactivated"}
                </Badge>
              </div>
              <h2 className="mt-2 break-words type-section-title">{user.full_name}</h2>
              <p className="mt-0.5 break-all font-mono text-sm text-ink-muted">
                @{user.username}
              </p>
              <p className="mt-0.5 break-all text-sm text-ink-secondary">{user.email}</p>
            </div>
          </div>

          <dl className="mt-5 grid gap-4 border-t border-line pt-5 text-sm sm:grid-cols-2">
            <div>
              <dt className={labelClass}>University</dt>
              <dd className="mt-1 break-words font-medium text-ink">{user.university}</dd>
            </div>
            <div>
              <dt className={labelClass}>Class / Cohort</dt>
              <dd className="mt-1 break-words font-medium text-ink">{user.class_name}</dd>
            </div>
            <div>
              <dt className={labelClass}>Member since</dt>
              <dd className="mt-1 font-medium text-ink">{formatCompetitionDate(user.created_at)}</dd>
            </div>
            <div>
              <dt className={labelClass}>Account status</dt>
              <dd
                className={cn(
                  "mt-1 font-semibold",
                  user.is_active ? "text-success-fg" : "text-danger-fg",
                )}
              >
                {user.is_active ? "Active" : "Deactivated"}
              </dd>
            </div>
            {user.last_login_at && (
              <div className="sm:col-span-2">
                <dt className={labelClass}>Last sign-in</dt>
                <dd className="mt-1 font-medium text-ink">
                  {formatCompetitionDateTime(user.last_login_at)}
                </dd>
              </div>
            )}
          </dl>
        </Card>

        <Card className="lg:col-span-7">
          <div className="mb-4 flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-fg">
              <UserIcon className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="type-section-title">Edit Details</h2>
              <p className="mt-0.5 type-body-sm">
                Shown to competition organizers. Your username and email are not editable here.
              </p>
            </div>
          </div>

          {statusMessage && (
            <Alert variant="success" className="mb-4">
              {statusMessage}
            </Alert>
          )}

          {error && (
            <Alert variant="danger" className="mb-4">
              {error}
            </Alert>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <Input
              id="profileFullName"
              name="full_name"
              type="text"
              label="Full name"
              autoComplete="name"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                id="profileUniversity"
                name="university"
                type="text"
                label="University"
                autoComplete="organization"
                required
                minLength={2}
                value={university}
                onChange={(e) => setUniversity(e.target.value)}
              />
              <Input
                id="profileClass"
                name="class_name"
                type="text"
                label="Class / Cohort"
                required
                value={className}
                onChange={(e) => setClassName(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button type="submit" loading={saving}>
                {saving ? "Saving..." : "Save Changes"}
              </Button>
              <span className="type-body-sm">Changes are applied to your account immediately.</span>
            </div>
          </form>
        </Card>
      </div>

      <section aria-labelledby="participation-title" className="mt-8">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="participation-title" className="type-section-title">
              Participation
            </h2>
            <p className="mt-0.5 type-body-sm">
              Statistics, competition history and milestones from your registered contests.
            </p>
          </div>
        </div>

        {historyLoading ? (
          <ParticipationSkeleton />
        ) : historyError ? (
          <Card>
            <Alert variant="danger" title="We couldn't load your participation">
              {historyError}
            </Alert>
            <div className="mt-4">
              <Button variant="secondary" onClick={() => void loadParticipation()}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Try again
              </Button>
            </div>
          </Card>
        ) : registrationEntries.length === 0 ? (
          <Card padding="none">
            <EmptyState
              icon={<History className="h-5 w-5" aria-hidden="true" />}
              title="No competition history yet"
              description="Register for a competition to unlock your participation statistics, history timeline and achievements."
              action={
                <Link href="/dashboard" className={buttonClasses({ size: "md" })}>
                  Browse competitions
                </Link>
              }
            />
          </Card>
        ) : (
          <>
            <ParticipationStats stats={stats} />

            {stats.banned > 0 && (
              <Alert variant="warning" className="mt-4">
                You have a ban recorded in {stats.banned}{" "}
                {stats.banned === 1 ? "competition" : "competitions"}. Review the history below for
                details.
              </Alert>
            )}

            <div className="mt-6 grid gap-6 lg:grid-cols-12">
              <Card padding="none" className="lg:col-span-8">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
                  <div className="flex items-center gap-2">
                    <History className="h-5 w-5 text-brand-fg" aria-hidden="true" />
                    <h3 className="type-section-title">Competition history</h3>
                  </div>
                  <span className="type-body-sm">
                    {registrationEntries.length} registered
                  </span>
                </header>
                <ul className="divide-y divide-line">
                  {registrationEntries.map(({ competition, registration }) => (
                    <HistoryRow
                      key={competition.id}
                      competition={competition}
                      registration={registration}
                    />
                  ))}
                </ul>
              </Card>

              <Card className="flex flex-col lg:col-span-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-5 w-5 text-brand-fg" aria-hidden="true" />
                    <h3 className="type-section-title">Achievements</h3>
                  </div>
                  <Badge variant={earnedCount > 0 ? "success" : "neutral"}>
                    {earnedCount} of {achievements.length}
                  </Badge>
                </div>
                <p className="mt-1 type-body-sm">
                  Milestones earned from your real registration activity.
                </p>
                <ul className="mt-4 space-y-2.5">
                  {achievements.map((achievement) => {
                    const Icon = achievement.icon;
                    return (
                      <li
                        key={achievement.id}
                        className={cn(
                          "flex items-start gap-3 rounded-xl border p-3",
                          achievement.unlocked
                            ? "border-success-border bg-success-soft/60"
                            : "border-line bg-surface-muted/40",
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                            achievement.unlocked
                              ? "bg-success-soft text-success-fg"
                              : "bg-surface-muted text-ink-muted",
                          )}
                          aria-hidden="true"
                        >
                          {achievement.unlocked ? (
                            <Icon className="h-4 w-4" />
                          ) : (
                            <Lock className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p
                            className={cn(
                              "text-sm font-semibold",
                              achievement.unlocked ? "text-ink" : "text-ink-muted",
                            )}
                          >
                            {achievement.title}
                          </p>
                          <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                            {achievement.description}
                          </p>
                          <span className="sr-only">
                            {achievement.unlocked ? " — earned" : " — locked"}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
