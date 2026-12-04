"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Clock,
  GraduationCap,
  Play,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";

export default function DashboardPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [joinNotice, setJoinNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <Card>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Verifying your session...
          </p>
        </Card>
      </div>
    );
  }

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
            Review the competition rules, verify your university profile, and prepare to start your
            90-minute individual session.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            setJoinNotice(
              "Competition management endpoints will connect here in Phase 4 so you can register for and start a published contest.",
            )
          }
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-500"
        >
          <Play className="h-4 w-4" />
          Join / Start Competition
        </button>
      </div>

      {joinNotice && (
        <div className="mb-6 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/50 dark:text-indigo-200">
          {joinNotice}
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
            Awaiting Contest
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            No live competition is currently open for enrollment.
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
            90:00
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Individual 90-minute timer starts when you enter an active contest.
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
            05:00
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            500 pts initial score, decaying by 100 pts each completed minute.
          </p>
        </Card>
      </div>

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
          </ul>
        </Card>
      </div>
    </div>
  );
}
