"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  GraduationCap,
  Play,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Badge, Card } from "@/components/ui";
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
        <Card>
          <p className="text-sm text-slate-500 dark:text-slate-400">Verifying your session...</p>
        </Card>
      </div>
    );
  }

  const reg = primaryCompetition?.my_registration;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Welcome Section */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <Badge variant="brand">{user.role}</Badge>
            <Badge variant="success">Account Active</Badge>
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Welcome, {user.full_name}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Review the competition rules, verify your university profile, and start your 90-minute
            individual session.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {(user.role === "ADMIN" || user.role === "ORGANIZER") && (
            <Link
              href="/admin"
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Open Admin Console
            </Link>
          )}
          {primaryCompetition && !reg && primaryCompetition.status !== "ENDED" && (
            <button
              type="button"
              disabled={busyId === primaryCompetition.id}
              onClick={() => handleRegister(primaryCompetition)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-500 disabled:opacity-60"
            >
              <Play className="h-4 w-4" />
              {busyId === primaryCompetition.id ? "Registering..." : "Join Competition"}
            </button>
          )}
          {primaryCompetition && reg && primaryCompetition.status === "LIVE" && (
            <button
              type="button"
              disabled={busyId === primaryCompetition.id || reg.status === "COMPLETED" || reg.is_banned}
              onClick={() => handleStartOrResume(primaryCompetition)}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-500 disabled:opacity-60"
            >
              <Play className="h-4 w-4" />
              {reg.is_banned
                ? "Banned"
                : reg.status === "IN_PROGRESS"
                  ? "Resume Competition"
                  : reg.status === "COMPLETED"
                    ? "Session Completed"
                    : "Start 90-Min Session"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
          {error}
        </div>
      )}

      {notice && (
        <div className="mb-6 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Status & Remaining Time Cards */}
      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Competition Status
            </span>
            <ShieldCheck className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">
            {primaryCompetition ? primaryCompetition.status : "Awaiting Contest"}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {primaryCompetition
              ? primaryCompetition.title
              : "No published competition is currently available."}
          </p>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Remaining Competition Time
            </span>
            <Clock className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-3 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatClock(liveRemainingSeconds)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {reg?.status === "IN_PROGRESS"
              ? "Server-authoritative timer running"
              : "Individual 90-minute timer starts when you enter a live contest."}
          </p>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Per-Problem Window
            </span>
            <UserCheck className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-3 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatClock(primaryCompetition?.problem_duration_seconds ?? 300)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            500 pts initial score, decaying by 100 pts each completed minute.
          </p>
        </Card>
      </div>

      {/* Published Competitions List */}
      <Card className="mt-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Available Competitions
            </h2>
          </div>
        </div>

        {fetching ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">Loading competitions...</p>
        ) : competitions.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No published competitions yet. Check back soon or contact your organizer.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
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
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Starts: {new Date(comp.start_time).toLocaleString()}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
                      {comp.title}
                    </h3>
                    <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                      {comp.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {(comp.status === "LIVE" || comp.status === "ENDED") && (
                      <Link
                        href={`/leaderboard/${comp.id}`}
                        className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Leaderboard
                      </Link>
                    )}
                    {!compReg && comp.status !== "ENDED" && (
                      <button
                        type="button"
                        disabled={busyId === comp.id}
                        onClick={() => handleRegister(comp)}
                        className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
                      >
                        {busyId === comp.id ? "Joining..." : "Register"}
                      </button>
                    )}
                    {compReg && comp.status === "LIVE" && (
                      <button
                        type="button"
                        disabled={busyId === comp.id || compReg.status === "COMPLETED" || compReg.is_banned}
                        onClick={() => handleStartOrResume(comp)}
                        className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                      >
                        {compReg.is_banned
                          ? "Banned"
                          : compReg.status === "IN_PROGRESS"
                            ? "Resume"
                            : compReg.status === "COMPLETED"
                              ? "Completed"
                              : "Start Session"}
                      </button>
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
              <GraduationCap className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Participant Information
              </h2>
            </div>
            <Link
              href="/profile"
              className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Edit profile
            </Link>
          </div>

          <dl className="space-y-3 text-sm">
            <div className="flex justify-between gap-4 border-b border-slate-100 pb-2 dark:border-slate-800">
              <dt className="text-slate-500 dark:text-slate-400">Username</dt>
              <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                @{user.username}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-100 pb-2 dark:border-slate-800">
              <dt className="text-slate-500 dark:text-slate-400">Email</dt>
              <dd className="font-medium text-slate-800 dark:text-slate-200">{user.email}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-100 pb-2 dark:border-slate-800">
              <dt className="text-slate-500 dark:text-slate-400">University</dt>
              <dd className="font-medium text-slate-800 dark:text-slate-200">{user.university}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Class / Cohort</dt>
              <dd className="font-medium text-slate-800 dark:text-slate-200">{user.class_name}</dd>
            </div>
          </dl>
        </Card>

        <Card className="lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Competition Rules Summary
              </h2>
            </div>
            <Link
              href="/rules"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Full rules
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
            <li>
              • <strong>Individual competition:</strong> Solve challenges independently within your
              90-minute server-enforced window.
            </li>
            <li>
              • <strong>Sequential unlock:</strong> Only one problem is active at a time. You
              cannot skip ahead or revisit previous problems.
            </li>
            <li>
              • <strong>5-minute dynamic scoring:</strong> First accepted solution awards{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs dark:bg-slate-800">
                max(0, 500 - 100 * floor(elapsed_seconds / 60))
              </code>
              .
            </li>
            <li>
              • <strong>Persistent timers:</strong> Refreshing or logging back in never resets your
              contest or problem timer.
            </li>
            <li>
              • <strong>AI watermark policy:</strong> Copy and paste is disabled in the editor. A
              first AI watermark detection is a warning; a second bans you from the competition.
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
