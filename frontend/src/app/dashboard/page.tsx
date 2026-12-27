"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Compass,
  GraduationCap,
  Play,
  RefreshCw,
  Search,
  Trophy,
  UserCheck,
  X,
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
import { CompetitionBadges, CompetitionCard } from "@/components/competition-card";
import { cn } from "@/lib/cn";
import {
  formatCompetitionDateTime,
  formatDurationMinutes,
  formatProblemWindow,
} from "@/lib/competition-display";
import { ApiError, competitionsApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { CompetitionPublic } from "@/types/competition";

type StatusFilter = "ALL" | "LIVE" | "PUBLISHED" | "ENDED";
type FeedbackSource = "featured" | "list";

interface ActionFeedback {
  competitionId: string;
  source: FeedbackSource;
  message: string;
}

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "LIVE", label: "Live" },
  { key: "PUBLISHED", label: "Upcoming" },
  { key: "ENDED", label: "Ended" },
];

function earliestStartFirst(a: CompetitionPublic, b: CompetitionPublic): number {
  return Date.parse(a.start_time) - Date.parse(b.start_time);
}

/** Pick the most relevant contest for the participant without altering the listing order. */
function pickFeaturedCompetition(items: CompetitionPublic[]): CompetitionPublic | null {
  if (items.length === 0) return null;
  const live = items.filter((item) => item.status === "LIVE");
  const inProgress = live.find(
    (item) => item.my_registration && !item.my_registration.is_banned && item.my_registration.status === "IN_PROGRESS",
  );
  if (inProgress) return inProgress;
  const readyToStart = live.find(
    (item) => item.my_registration && !item.my_registration.is_banned && item.my_registration.status === "REGISTERED",
  );
  if (readyToStart) return readyToStart;
  const openLive = live.find((item) => !item.my_registration);
  if (openLive) return openLive;
  if (live.length > 0) return live[0];

  const upcoming = items.filter((item) => item.status === "PUBLISHED").sort(earliestStartFirst);
  const registeredUpcoming = upcoming.find((item) => item.my_registration);
  if (registeredUpcoming) return registeredUpcoming;
  if (upcoming.length > 0) return upcoming[0];

  const ended = items.filter((item) => item.status === "ENDED");
  if (ended.length > 0) return ended[0];
  return items[0];
}

function filterTabClasses(active: boolean): string {
  return cn(
    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
    active
      ? "border-brand-600 bg-brand-600 text-white shadow-sm"
      : "border-line bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink",
  );
}

function DashboardSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading competitions and registration status…</span>
      <div aria-hidden="true">
        <div className="grid gap-6 lg:grid-cols-12">
          <Card padding="lg" className="lg:col-span-8">
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-5 w-36 rounded-full" />
            </div>
            <Skeleton className="mt-4 h-7 w-2/3" />
            <Skeleton className="mt-3 h-4 w-full" />
            <Skeleton className="mt-2 h-4 w-4/5" />
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
            <div className="mt-6 flex gap-2">
              <Skeleton className="h-10 w-36 rounded-xl" />
              <Skeleton className="h-10 w-28 rounded-xl" />
            </div>
          </Card>
          <Card className="lg:col-span-4">
            <div className="flex items-center gap-2">
              <Skeleton className="h-9 w-9 rounded-xl" />
              <Skeleton className="h-5 w-28" />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} className="h-20 w-full rounded-xl" />
              ))}
            </div>
          </Card>
        </div>

        <div className="mt-8 flex items-center gap-2.5">
          <Skeleton className="h-10 w-10 rounded-xl" />
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-3 w-56" />
          </div>
        </div>
        <Card padding="none" className="mt-4 p-4 sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:justify-between">
            <Skeleton className="h-16 w-full max-w-sm rounded-xl" />
            <Skeleton className="h-16 w-full max-w-md rounded-xl" />
          </div>
        </Card>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {[0, 1].map((index) => (
            <Card key={index} padding="none" className="p-5">
              <Skeleton className="h-5 w-48 rounded-full" />
              <Skeleton className="mt-3 h-6 w-3/4" />
              <Skeleton className="mt-2 h-4 w-full" />
              <Skeleton className="mt-2 h-4 w-5/6" />
              <Skeleton className="mt-5 h-20 w-full rounded-xl" />
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { user, token, loading } = useAuth();
  const userId = user?.id;

  const [competitions, setCompetitions] = useState<CompetitionPublic[]>([]);
  const [fetching, setFetching] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ competitionId: string; action: "register" | "start" } | null>(null);
  const [actionError, setActionError] = useState<ActionFeedback | null>(null);
  const [actionNotice, setActionNotice] = useState<ActionFeedback | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");

  const loadCompetitions = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!token) return;
      if (!options?.silent) setFetching(true);
      setLoadError(null);
      try {
        const res = await competitionsApi.list(token);
        setCompetitions(res.items);
      } catch (err) {
        setLoadError(err instanceof ApiError ? err.message : "Failed to load competitions.");
      } finally {
        if (!options?.silent) setFetching(false);
      }
    },
    [token],
  );

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (token && userId) {
      void loadCompetitions();
    }
  }, [token, userId, loadCompetitions]);

  const handleRegister = async (comp: CompetitionPublic, source: FeedbackSource) => {
    if (!token || busy) return;
    setBusy({ competitionId: comp.id, action: "register" });
    setActionError(null);
    setActionNotice(null);
    try {
      await competitionsApi.register(comp.id, token);
      const message =
        comp.status === "LIVE"
          ? `Registered for "${comp.title}". You can start your session now.`
          : `Registered for "${comp.title}". Your spot is saved until the contest goes live.`;
      setActionNotice({ competitionId: comp.id, source, message });
      await loadCompetitions({ silent: true });
    } catch (err) {
      setActionError({
        competitionId: comp.id,
        source,
        message: err instanceof ApiError ? err.message : "Failed to register.",
      });
    } finally {
      setBusy(null);
    }
  };

  const handleStartOrResume = async (comp: CompetitionPublic, source: FeedbackSource) => {
    if (!token || busy) return;
    setBusy({ competitionId: comp.id, action: "start" });
    setActionError(null);
    setActionNotice(null);
    try {
      await competitionsApi.start(comp.id, token);
      router.push(`/competition/${comp.id}`);
    } catch (err) {
      setActionError({
        competitionId: comp.id,
        source,
        message: err instanceof ApiError ? err.message : "Failed to start competition.",
      });
    } finally {
      setBusy(null);
    }
  };

  const featured = useMemo(() => pickFeaturedCompetition(competitions), [competitions]);

  const filterCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      ALL: competitions.length,
      LIVE: 0,
      PUBLISHED: 0,
      ENDED: 0,
    };
    for (const comp of competitions) {
      if (comp.status === "PUBLISHED" || comp.status === "LIVE" || comp.status === "ENDED") {
        counts[comp.status] += 1;
      }
    }
    return counts;
  }, [competitions]);

  const filteredCompetitions = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return competitions.filter((comp) => {
      if (statusFilter !== "ALL" && comp.status !== statusFilter) return false;
      if (!needle) return true;
      return (
        comp.title.toLowerCase().includes(needle) ||
        comp.description.toLowerCase().includes(needle)
      );
    });
  }, [competitions, query, statusFilter]);

  const clearFilters = () => {
    setQuery("");
    setStatusFilter("ALL");
  };

  if (loading || !user) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingState message="Verifying your session..." />
      </div>
    );
  }

  const initialLoading = fetching && competitions.length === 0 && !loadError;
  const hasCompetitions = competitions.length > 0;
  const liveCount = filterCounts.LIVE;
  const upcomingCount = filterCounts.PUBLISHED;
  const endedCount = filterCounts.ENDED;
  const registrationCount = competitions.filter((comp) => comp.my_registration).length;
  const inProgressCount = competitions.filter(
    (comp) => comp.my_registration?.status === "IN_PROGRESS",
  ).length;
  const hasActiveFilters = query.trim().length > 0 || statusFilter !== "ALL";

  let featuredCopy = "";
  let featuredActions: React.ReactNode = null;
  if (featured) {
    const reg = featured.my_registration;
    if (featured.status === "ENDED") {
      featuredCopy =
        "This competition has ended and registration is closed. Check the leaderboard for final results, or review your participation history on your profile.";
      featuredActions = (
        <>
          <Link
            href={`/leaderboard/${featured.id}`}
            className={buttonClasses({ variant: "secondary", size: "lg" })}
          >
            <Trophy className="h-4 w-4" aria-hidden="true" />
            View leaderboard
          </Link>
          <Link href="/profile" className={buttonClasses({ variant: "ghost", size: "lg" })}>
            View my history
          </Link>
        </>
      );
    } else if (reg?.is_banned) {
      featuredCopy = `You are banned from this competition after repeated AI watermark warnings.${
        reg.ban_reason ? ` ${reg.ban_reason}` : ""
      }`;
      featuredActions = (
        <>
          {featured.status === "LIVE" && (
            <Link
              href={`/leaderboard/${featured.id}`}
              className={buttonClasses({ variant: "secondary", size: "lg" })}
            >
              <Trophy className="h-4 w-4" aria-hidden="true" />
              View leaderboard
            </Link>
          )}
          <Link href="/profile" className={buttonClasses({ variant: "ghost", size: "lg" })}>
            View profile
          </Link>
        </>
      );
    } else if (featured.status === "LIVE" && reg) {
      if (reg.status === "COMPLETED") {
        featuredCopy =
          "Your session for this competition is complete. Results are finalizing on the leaderboard.";
        featuredActions = (
          <Link
            href={`/leaderboard/${featured.id}`}
            className={buttonClasses({ variant: "secondary", size: "lg" })}
          >
            <Trophy className="h-4 w-4" aria-hidden="true" />
            View leaderboard
          </Link>
        );
      } else if (reg.status === "IN_PROGRESS") {
        featuredCopy = `Your session is in progress. Resume to continue from the server-saved state${
          reg.ends_at ? `; your timer ends ${formatCompetitionDateTime(reg.ends_at)}` : ""
        }.`;
        featuredActions = (
          <>
            <Button
              size="lg"
              variant="success"
              loading={busy?.competitionId === featured.id && busy.action === "start"}
              disabled={busy !== null}
              onClick={() => void handleStartOrResume(featured, "featured")}
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {busy?.competitionId === featured.id && busy.action === "start"
                ? "Resuming…"
                : "Resume session"}
            </Button>
            <Link
              href={`/leaderboard/${featured.id}`}
              className={buttonClasses({ variant: "secondary", size: "lg" })}
            >
              <Trophy className="h-4 w-4" aria-hidden="true" />
              Leaderboard
            </Link>
          </>
        );
      } else {
        featuredCopy = `The contest is live and your registration is confirmed. Starting begins your personal ${featured.duration_minutes}-minute timer — it can't be paused.`;
        featuredActions = (
          <>
            <Button
              size="lg"
              variant="success"
              loading={busy?.competitionId === featured.id && busy.action === "start"}
              disabled={busy !== null}
              onClick={() => void handleStartOrResume(featured, "featured")}
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {busy?.competitionId === featured.id && busy.action === "start"
                ? "Starting…"
                : "Start session"}
            </Button>
            <Link
              href={`/leaderboard/${featured.id}`}
              className={buttonClasses({ variant: "secondary", size: "lg" })}
            >
              <Trophy className="h-4 w-4" aria-hidden="true" />
              Leaderboard
            </Link>
          </>
        );
      }
    } else if (featured.status === "LIVE") {
      featuredCopy = `This contest is live now. Register to join, then start your ${featured.duration_minutes}-minute session when you're ready.`;
      featuredActions = (
        <>
          <Button
            size="lg"
            loading={busy?.competitionId === featured.id && busy.action === "register"}
            disabled={busy !== null}
            onClick={() => void handleRegister(featured, "featured")}
          >
            {busy?.competitionId === featured.id && busy.action === "register"
              ? "Registering…"
              : "Register for live contest"}
          </Button>
          <Link
            href={`/leaderboard/${featured.id}`}
            className={buttonClasses({ variant: "secondary", size: "lg" })}
          >
            <Trophy className="h-4 w-4" aria-hidden="true" />
            Leaderboard
          </Link>
        </>
      );
    } else if (reg) {
      featuredCopy = `You're registered for this upcoming contest. It starts ${formatCompetitionDateTime(
        featured.start_time,
      )}. The Start button appears once organizers make the contest live.`;
      featuredActions = (
        <a href="#discover-title" className={buttonClasses({ variant: "secondary", size: "lg" })}>
          See all competitions
        </a>
      );
    } else {
      featuredCopy = `Upcoming contest starting ${formatCompetitionDateTime(
        featured.start_time,
      )}. Register now to reserve your spot — your ${featured.duration_minutes}-minute timer only starts when you choose to enter.`;
      featuredActions = (
        <Button
          size="lg"
          loading={busy?.competitionId === featured.id && busy.action === "register"}
          disabled={busy !== null}
          onClick={() => void handleRegister(featured, "featured")}
        >
          {busy?.competitionId === featured.id && busy.action === "register"
            ? "Registering…"
            : "Register"}
        </Button>
      );
    }
  }

  const featuredError =
    featured && actionError?.competitionId === featured.id && actionError.source === "featured"
      ? actionError.message
      : null;
  const featuredNotice =
    featured && actionNotice?.competitionId === featured.id && actionNotice.source === "featured"
      ? actionNotice.message
      : null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow={
          <>
            <Badge variant="brand">{user.role}</Badge>
            <Badge variant="success" dot>
              Account active
            </Badge>
          </>
        }
        title={`Welcome, ${user.full_name}`}
        description="Track your registrations, discover open contests, and jump into your next timed session."
        actions={
          <>
            <Link href="/profile" className={buttonClasses({ variant: "secondary", size: "md" })}>
              View profile
            </Link>
            {(user.role === "ADMIN" || user.role === "ORGANIZER") && (
              <Link href="/admin" className={buttonClasses({ variant: "primary", size: "md" })}>
                Open Admin Console
              </Link>
            )}
          </>
        }
      />

      {loadError && hasCompetitions && (
        <Alert variant="danger" className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{loadError}</span>
            <Button
              size="sm"
              variant="secondary"
              loading={fetching}
              onClick={() => void loadCompetitions()}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Try again
            </Button>
          </div>
        </Alert>
      )}

      {initialLoading && <DashboardSkeleton />}

      {!initialLoading && loadError && !hasCompetitions && (
        <Card padding="lg">
          <Alert variant="danger" title="We couldn't load competitions">
            {loadError}
          </Alert>
          <div className="mt-4">
            <Button loading={fetching} onClick={() => void loadCompetitions()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Try again
            </Button>
          </div>
        </Card>
      )}

      {!initialLoading && !loadError && !hasCompetitions && (
        <Card padding="none">
          <EmptyState
            icon={<CalendarClock className="h-5 w-5" aria-hidden="true" />}
            title="No competitions published yet"
            description="When an organizer publishes a competition, it will appear here with its schedule, registration status and participant count."
            action={
              <Link
                href="/rules"
                className={buttonClasses({ variant: "secondary", size: "sm" })}
              >
                Read competition rules
              </Link>
            }
          />
        </Card>
      )}

      {!initialLoading && hasCompetitions && (
        <>
          <section aria-label="Competition overview" className="grid gap-6 lg:grid-cols-12">
            <Card tone="brand" padding="lg" className="flex flex-col lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="type-label flex items-center gap-1.5 text-brand-fg">
                  <Compass className="h-4 w-4" aria-hidden="true" />
                  Next step
                </p>
                {featured && <CompetitionBadges competition={featured} />}
              </div>

              {featured ? (
                <>
                  <h2 className="mt-3 type-section-title sm:text-xl">{featured.title}</h2>
                  <p className="mt-2 max-w-3xl type-body">{featuredCopy}</p>

                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-brand-soft-border/70 pt-4 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="type-label">Starts</dt>
                      <dd className="mt-0.5 font-medium text-ink">
                        {formatCompetitionDateTime(featured.start_time)}
                      </dd>
                    </div>
                    <div>
                      <dt className="type-label">Duration</dt>
                      <dd className="mt-0.5 font-medium text-ink">
                        {formatDurationMinutes(featured.duration_minutes)}
                      </dd>
                    </div>
                    <div>
                      <dt className="type-label">Problem window</dt>
                      <dd className="mt-0.5 font-medium text-ink">
                        {formatProblemWindow(featured.problem_duration_seconds)}
                      </dd>
                    </div>
                    <div>
                      <dt className="type-label">Participants</dt>
                      <dd className="mt-0.5 font-medium text-ink">
                        {featured.registration_count} registered
                      </dd>
                    </div>
                  </dl>

                  {(featuredNotice || featuredError) && (
                    <div className="mt-4 space-y-2">
                      {featuredNotice && <Alert variant="success">{featuredNotice}</Alert>}
                      {featuredError && <Alert variant="danger">{featuredError}</Alert>}
                    </div>
                  )}

                  {featuredActions && (
                    <div className="mt-5 flex flex-wrap items-center gap-2">
                      {featuredActions}
                    </div>
                  )}
                </>
              ) : (
                <EmptyState
                  className="py-6"
                  icon={<CalendarClock className="h-5 w-5" aria-hidden="true" />}
                  title="No competition selected"
                  description="Publish a competition to see it highlighted here."
                />
              )}
            </Card>

            <Card className="flex flex-col lg:col-span-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand-fg">
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="type-section-title">At a glance</h2>
                  <p className="type-body-sm">Your competitions and registrations</p>
                </div>
              </div>

              <dl className="mt-4 grid flex-1 grid-cols-2 gap-3">
                <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                  <dt className="type-label flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
                    Live now
                  </dt>
                  <dd className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-ink">
                    {liveCount}
                  </dd>
                  <p className="mt-0.5 text-[11px] text-ink-muted">Open to register</p>
                </div>
                <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                  <dt className="type-label flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-brand-500" aria-hidden="true" />
                    Upcoming
                  </dt>
                  <dd className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-ink">
                    {upcomingCount}
                  </dd>
                  <p className="mt-0.5 text-[11px] text-ink-muted">Scheduled contests</p>
                </div>
                <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                  <dt className="type-label flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Registered
                  </dt>
                  <dd className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-ink">
                    {registrationCount}
                  </dd>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    {inProgressCount > 0
                      ? `${inProgressCount} session${inProgressCount === 1 ? "" : "s"} in progress`
                      : "Across all contests"}
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                  <dt className="type-label flex items-center gap-1.5">
                    <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                    Ended
                  </dt>
                  <dd className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-ink">
                    {endedCount}
                  </dd>
                  <p className="mt-0.5 text-[11px] text-ink-muted">Registration closed</p>
                </div>
              </dl>
            </Card>
          </section>

          <section aria-labelledby="discover-title" className="mt-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand-fg">
                  <CalendarClock className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 id="discover-title" className="type-section-title">
                    Discover competitions
                  </h2>
                  <p className="mt-0.5 type-body-sm">Search and filter published contests by status.</p>
                </div>
              </div>
              <p className="type-body-sm" aria-live="polite">
                Showing <span className="font-semibold text-ink">{filteredCompetitions.length}</span> of{" "}
                {competitions.length}
              </p>
            </div>

            <Card padding="none" className="mt-4 p-4 sm:p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="w-full lg:max-w-sm">
                  <Input
                    id="competition-search"
                    type="search"
                    label="Search competitions"
                    placeholder="Search by title or description"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </div>
                <div className="min-w-0">
                  <p id="status-filter-label" className="mb-1.5 text-sm font-medium text-ink-secondary">
                    Filter by status
                  </p>
                  <div
                    role="group"
                    aria-labelledby="status-filter-label"
                    className="flex flex-wrap gap-1.5"
                  >
                    {STATUS_FILTERS.map((filter) => {
                      const active = statusFilter === filter.key;
                      return (
                        <button
                          key={filter.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setStatusFilter(filter.key)}
                          className={filterTabClasses(active)}
                        >
                          {filter.label}
                          <span
                            className={cn(
                              "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                              active ? "bg-white/20 text-white" : "bg-surface-muted text-ink-muted",
                            )}
                          >
                            {filterCounts[filter.key]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              {hasActiveFilters && (
                <div className="mt-3 border-t border-line pt-3">
                  <Button variant="ghost" size="sm" onClick={clearFilters}>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Clear search and filters
                  </Button>
                </div>
              )}
            </Card>

            {filteredCompetitions.length === 0 ? (
              <Card padding="none" className="mt-4">
                <EmptyState
                  icon={<Search className="h-5 w-5" aria-hidden="true" />}
                  title="No competitions match your filters"
                  description="Try a different search term or clear the status filter to see every competition."
                  action={
                    <Button variant="secondary" size="sm" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  }
                />
              </Card>
            ) : (
              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                {filteredCompetitions.map((comp) => {
                  const compBusy = busy?.competitionId === comp.id ? busy.action : null;
                  const compError =
                    actionError?.competitionId === comp.id && actionError.source === "list"
                      ? actionError.message
                      : null;
                  const compNotice =
                    actionNotice?.competitionId === comp.id && actionNotice.source === "list"
                      ? actionNotice.message
                      : null;
                  return (
                    <CompetitionCard
                      key={comp.id}
                      competition={comp}
                      busyAction={compBusy}
                      anyBusy={busy !== null}
                      notice={compNotice}
                      error={compError}
                      onRegister={(item) => void handleRegister(item, "list")}
                      onStart={(item) => void handleStartOrResume(item, "list")}
                    />
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {!initialLoading && (
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-5 w-5 text-brand-fg" aria-hidden="true" />
                <h2 className="type-section-title">Participant information</h2>
              </div>
              <Link
                href="/profile"
                className="rounded-sm text-xs font-semibold text-brand-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                Edit profile
              </Link>
            </div>

            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-4 border-b border-line pb-2">
                <dt className="shrink-0 text-ink-muted">Username</dt>
                <dd className="min-w-0 break-all text-right font-mono font-semibold text-ink">
                  @{user.username}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-line pb-2">
                <dt className="shrink-0 text-ink-muted">Email</dt>
                <dd className="min-w-0 break-all text-right font-medium text-ink">{user.email}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-line pb-2">
                <dt className="shrink-0 text-ink-muted">University</dt>
                <dd className="min-w-0 break-words text-right font-medium text-ink">{user.university}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="shrink-0 text-ink-muted">Class / Cohort</dt>
                <dd className="min-w-0 break-words text-right font-medium text-ink">{user.class_name}</dd>
              </div>
            </dl>
          </Card>

          <Card className="lg:col-span-7">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-brand-fg" aria-hidden="true" />
                <h2 className="type-section-title">Competition rules summary</h2>
              </div>
              <Link
                href="/rules"
                className="inline-flex items-center gap-1 rounded-sm text-xs font-semibold text-brand-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                Full rules
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <ul className="space-y-2.5 text-sm text-ink-secondary">
              <li>
                • <strong className="text-ink">Individual competition:</strong> Solve challenges
                independently within your 90-minute server-enforced window.
              </li>
              <li>
                • <strong className="text-ink">Sequential unlock:</strong> Only one problem is active
                at a time. You cannot skip ahead or revisit previous problems.
              </li>
              <li>
                • <strong className="text-ink">5-minute dynamic scoring:</strong> First accepted
                solution awards{" "}
                <code className="type-code break-words rounded bg-surface-muted px-1 py-0.5 text-ink">
                  max(0, 500 - 100 * floor(elapsed_seconds / 60))
                </code>
                .
              </li>
              <li>
                • <strong className="text-ink">Persistent timers:</strong> Refreshing or logging back
                in never resets your contest or problem timer.
              </li>
              <li>
                • <strong className="text-ink">AI watermark policy:</strong> Copy and paste is
                disabled in the editor. A first AI watermark detection is a warning; a second bans
                you from the competition.
              </li>
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}
