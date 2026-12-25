"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Clock,
  GraduationCap,
  Play,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Alert, Badge, Button, Card, EmptyState, LoadingState, PageHeader, buttonClasses } from "@/components/ui";
import { ApiError, competitionsApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { CompetitionPublic, CompetitionStatus } from "@/types/competition";

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

const COMP_BADGE: Record<CompetitionStatus, "neutral" | "brand" | "success" | "warning"> = {
  DRAFT: "neutral",
  PUBLISHED: "brand",
  LIVE: "success",
  ENDED: "warning",
};

const statLabel = "type-label";
const statValue = "mt-3 font-mono text-2xl font-bold tabular-nums text-ink";

export default function DashboardPage() {
  const router = useRouter();
  const { user, token, loading } = useAuth();

  const [competitions, setCompetitions] = useState<CompetitionPublic[]>([]);
  const [fetching, setFetching] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tickOffset, setTickOffset] = useState(0);

  const loadCompetitions = useCallback(async () => {
    if (!token) return;
    setFetching(true);
    setError(null);
    try {
      const res = await competitionsApi.list(token);
      setCompetitions(res.items);
      setTickOffset(0);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load competitions.");
    } finally {
      setFetching(false);
    }
  }, [token]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (token && user) {
      void loadCompetitions();
    }
  }, [token, user, loadCompetitions]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setTickOffset((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const primaryCompetition = useMemo(() => {
    return (
      competitions.find((c) => c.status === "LIVE") ||
      competitions.find((c) => c.status === "PUBLISHED") ||
      competitions[0] ||
      null
    );
  }, [competitions]);

  const liveRemainingSeconds = useMemo(() => {
    const reg = primaryCompetition?.my_registration;
    if (reg?.remaining_seconds !== null && reg?.remaining_seconds !== undefined) {
      return Math.max(0, reg.remaining_seconds - tickOffset);
    }
    if (primaryCompetition) {
      return primaryCompetition.duration_minutes * 60;
    }
    return 90 * 60;
  }, [primaryCompetition, tickOffset]);

  const handleRegister = async (comp: CompetitionPublic) => {
    if (!token) return;
    setBusyId(comp.id);
    setError(null);
    setNotice(null);
    try {
      await competitionsApi.register(comp.id, token);
      setNotice(`Registered for "${comp.title}".`);
      await loadCompetitions();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to register.");
    } finally {
      setBusyId(null);
    }
  };

  const handleStartOrResume = async (comp: CompetitionPublic) => {
    if (!token) return;
    setBusyId(comp.id);
    setError(null);
    setNotice(null);
    try {
      await competitionsApi.start(comp.id, token);
      router.push(`/competition/${comp.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to start competition.");
    } finally {
      setBusyId(null);
    }
  };

  if (loading || !user) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingState message="Verifying your session..." />
      </div>
    );
  }

  const reg = primaryCompetition?.my_registration;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow={
          <>
            <Badge variant="brand">{user.role}</Badge>
            <Badge variant="success" dot>
              Account Active
            </Badge>
          </>
        }
        title={`Welcome, ${user.full_name}`}
        description="Review the competition rules, verify your university profile, and start your 90-minute individual session."
        actions={
          <>
            {(user.role === "ADMIN" || user.role === "ORGANIZER") && (
              <Link href="/admin" className={buttonClasses({ variant: "secondary", size: "md" })}>
                Open Admin Console
              </Link>
            )}
            {primaryCompetition && !reg && primaryCompetition.status !== "ENDED" && (
              <Button
                size="lg"
                loading={busyId === primaryCompetition.id}
                onClick={() => handleRegister(primaryCompetition)}
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                {busyId === primaryCompetition.id ? "Registering..." : "Join Competition"}
              </Button>
            )}
            {primaryCompetition && reg && primaryCompetition.status === "LIVE" && (
              <Button
                size="lg"
                variant="success"
                loading={busyId === primaryCompetition.id}
                disabled={reg.status === "COMPLETED" || reg.is_banned}
                onClick={() => handleStartOrResume(primaryCompetition)}
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                {reg.is_banned
                  ? "Banned"
                  : reg.status === "IN_PROGRESS"
                    ? "Resume Competition"
                    : reg.status === "COMPLETED"
                      ? "Session Completed"
                      : "Start 90-Min Session"}
              </Button>
            )}
          </>
        }
      />

      {error && (
        <Alert variant="danger" className="mb-6">
          {error}
        </Alert>
      )}

      {notice && (
        <Alert variant="success" className="mb-6">
          {notice}
        </Alert>
      )}

      {/* Status & Remaining Time Cards */}
      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <div className="flex items-center justify-between">
            <span className={statLabel}>Competition Status</span>
            <ShieldCheck className="h-4 w-4 text-brand-fg" aria-hidden="true" />
          </div>
          <p className={statValue}>{primaryCompetition ? primaryCompetition.status : "Awaiting Contest"}</p>
          <p className="mt-1 type-body-sm">
            {primaryCompetition
              ? primaryCompetition.title
              : "No published competition is currently available."}
          </p>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <span className={statLabel}>Remaining Competition Time</span>
            <Clock className="h-4 w-4 text-success-fg" aria-hidden="true" />
          </div>
          <p className={statValue}>{formatClock(liveRemainingSeconds)}</p>
          <p className="mt-1 type-body-sm">
            {reg?.status === "IN_PROGRESS"
              ? "Server-authoritative timer running"
              : "Individual 90-minute timer starts when you enter a live contest."}
          </p>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <span className={statLabel}>Per-Problem Window</span>
            <UserCheck className="h-4 w-4 text-warning-fg" aria-hidden="true" />
          </div>
          <p className={statValue}>{formatClock(primaryCompetition?.problem_duration_seconds ?? 300)}</p>
          <p className="mt-1 type-body-sm">
            500 pts initial score, decaying by 100 pts each completed minute.
          </p>
        </Card>
      </div>

      {/* Published Competitions List */}
      <Card className="mt-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-brand-fg" aria-hidden="true" />
            <h2 className="type-section-title">Available Competitions</h2>
          </div>
        </div>

        {fetching ? (
          <LoadingState card={false} message="Loading competitions..." className="py-6" />
        ) : competitions.length === 0 ? (
          <EmptyState
            icon={<CalendarClock className="h-5 w-5" aria-hidden="true" />}
            title="No published competitions yet"
            description="Check back soon or contact your organizer."
          />
        ) : (
          <div className="divide-y divide-line">
            {competitions.map((comp) => {
              const compReg = comp.my_registration;
              return (
                <div
                  key={comp.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"
                >
                  <div className="max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={COMP_BADGE[comp.status]}>{comp.status}</Badge>
                      {compReg && (
                        <Badge variant={compReg.is_banned ? "danger" : "brand"}>
                          {compReg.is_banned ? "BANNED" : compReg.status}
                        </Badge>
                      )}
                      {compReg && !compReg.is_banned && compReg.ai_warnings > 0 && (
                        <Badge variant="warning">AI warning {compReg.ai_warnings}/2</Badge>
                      )}
                      <span className="type-body-sm">
                        Starts: {new Date(comp.start_time).toLocaleString()}
                      </span>
                    </div>
                    <h3 className="mt-1.5 type-card-title">{comp.title}</h3>
                    <p className="mt-0.5 type-body">{comp.description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(comp.status === "LIVE" || comp.status === "ENDED") && (
                      <Link
                        href={`/leaderboard/${comp.id}`}
                        className={buttonClasses({ variant: "secondary", size: "sm" })}
                      >
                        Leaderboard
                      </Link>
                    )}
                    {!compReg && comp.status !== "ENDED" && (
                      <Button
                        size="sm"
                        loading={busyId === comp.id}
                        onClick={() => handleRegister(comp)}
                      >
                        {busyId === comp.id ? "Joining..." : "Register"}
                      </Button>
                    )}
                    {compReg && comp.status === "LIVE" && (
                      <Button
                        size="sm"
                        variant="success"
                        loading={busyId === comp.id}
                        disabled={compReg.status === "COMPLETED" || compReg.is_banned}
                        onClick={() => handleStartOrResume(comp)}
                      >
                        {compReg.is_banned
                          ? "Banned"
                          : compReg.status === "IN_PROGRESS"
                            ? "Resume"
                            : compReg.status === "COMPLETED"
                              ? "Completed"
                              : "Start Session"}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Participant Information & Competition Rules */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-brand-fg" aria-hidden="true" />
              <h2 className="type-section-title">Participant Information</h2>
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
              <dt className="text-ink-muted">Username</dt>
              <dd className="font-mono font-semibold text-ink">@{user.username}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-line pb-2">
              <dt className="text-ink-muted">Email</dt>
              <dd className="font-medium text-ink">{user.email}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-line pb-2">
              <dt className="text-ink-muted">University</dt>
              <dd className="font-medium text-ink">{user.university}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-muted">Class / Cohort</dt>
              <dd className="font-medium text-ink">{user.class_name}</dd>
            </div>
          </dl>
        </Card>

        <Card className="lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-brand-fg" aria-hidden="true" />
              <h2 className="type-section-title">Competition Rules Summary</h2>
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
              <code className="type-code rounded bg-surface-muted px-1 py-0.5 text-ink">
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
    </div>
  );
}
