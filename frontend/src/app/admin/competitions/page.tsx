"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Pencil,
  Play,
  Plus,
  Square,
  Trash2,
  Users,
} from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { adminCompetitionsApi, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { CompetitionPublic, CompetitionStatus, RegistrationAdminItem } from "@/types/competition";

const STATUS_BADGE: Record<CompetitionStatus, "neutral" | "brand" | "success" | "warning"> = {
  DRAFT: "neutral",
  PUBLISHED: "brand",
  LIVE: "success",
  ENDED: "warning",
};

const DEFAULT_RULES =
  "Individual competition. 90-minute timer. Problems unlock sequentially. " +
  "Each problem starts at 500 points and decreases by 100 points per minute. " +
  "Copy and paste is disabled in the code editor. AI-generated code and invisible AI watermark " +
  "characters are not allowed: the first detection is a warning, and a second detection bans you " +
  "from the competition.";

function toLocalDatetimeInput(isoDate: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${isoDate.getFullYear()}-${pad(isoDate.getMonth() + 1)}-${pad(isoDate.getDate())}T${pad(isoDate.getHours())}:${pad(isoDate.getMinutes())}`;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export default function AdminCompetitionsPage() {
  const router = useRouter();
  const { user, token, loading } = useAuth();

  const [competitions, setCompetitions] = useState<CompetitionPublic[]>([]);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create form
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [description, setDescription] = useState("");
  const [rules, setRules] = useState(DEFAULT_RULES);
  const [startTime, setStartTime] = useState(() =>
    toLocalDatetimeInput(new Date(Date.now() + 15 * 60 * 1000)),
  );
  const [durationMinutes, setDurationMinutes] = useState(90);
  const [problemDurationSeconds, setProblemDurationSeconds] = useState(300);
  const [creating, setCreating] = useState(false);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editRules, setEditRules] = useState("");

  // Registrations modal/drawer
  const [selectedComp, setSelectedComp] = useState<CompetitionPublic | null>(null);
  const [registrations, setRegistrations] = useState<RegistrationAdminItem[]>([]);
  const [loadingRegs, setLoadingRegs] = useState(false);

  const isStaff = user?.role === "ADMIN" || user?.role === "ORGANIZER";

  const loadCompetitions = useCallback(async () => {
    if (!token || !isStaff) return;
    setFetching(true);
    setError(null);
    try {
      const res = await adminCompetitionsApi.list(token);
      setCompetitions(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load competitions.");
    } finally {
      setFetching(false);
    }
  }, [token, isStaff]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    } else if (!loading && user && !isStaff) {
      router.replace("/dashboard");
    }
  }, [loading, user, isStaff, router]);

  useEffect(() => {
    if (token && isStaff) {
      void loadCompetitions();
    }
  }, [token, isStaff, loadCompetitions]);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slugEdited) {
      setSlug(slugify(val));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const created = await adminCompetitionsApi.create(token, {
        title,
        slug,
        description,
        rules,
        start_time: new Date(startTime).toISOString(),
        duration_minutes: durationMinutes,
        problem_duration_seconds: problemDurationSeconds,
      });
      setCompetitions((prev) => [created, ...prev]);
      setTitle("");
      setSlug("");
      setSlugEdited(false);
      setDescription("");
      setNotice(`Created competition "${created.title}". Players can see it and join right away.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create competition.");
    } finally {
      setCreating(false);
    }
  };

  const runAction = async (fn: () => Promise<CompetitionPublic>, successText: string) => {
    setError(null);
    setNotice(null);
    try {
      const updated = await fn();
      setCompetitions((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setNotice(successText);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action failed.");
    }
  };

  const startEditing = (comp: CompetitionPublic) => {
    setEditingId(comp.id);
    setEditTitle(comp.title);
    setEditDescription(comp.description);
    setEditRules(comp.rules);
  };

  const handleSaveEdit = async (compId: string) => {
    if (!token) return;
    await runAction(
      () =>
        adminCompetitionsApi.update(token, compId, {
          title: editTitle,
          description: editDescription,
          rules: editRules,
        }),
      "Competition details updated.",
    );
    setEditingId(null);
  };

  const handleDelete = async (comp: CompetitionPublic) => {
    if (!token) return;
    const confirmed = window.confirm(
      `Delete "${comp.title}" permanently?\n\nThis removes its problems, registrations, submissions, progress, leaderboard, and integrity events. Audit logs are kept. This cannot be undone.`,
    );
    if (!confirmed) return;
    setError(null);
    setNotice(null);
    try {
      await adminCompetitionsApi.remove(token, comp.id);
      setCompetitions((prev) => prev.filter((c) => c.id !== comp.id));
      if (selectedComp?.id === comp.id) setSelectedComp(null);
      setNotice(`Deleted competition "${comp.title}".`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete the competition.");
    }
  };

  const handleViewRegistrations = async (comp: CompetitionPublic) => {
    if (!token) return;
    setSelectedComp(comp);
    setLoadingRegs(true);
    setError(null);
    try {
      const res = await adminCompetitionsApi.registrations(token, comp.id);
      setRegistrations(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load registrations.");
    } finally {
      setLoadingRegs(false);
    }
  };

  if (loading || !user || !isStaff) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12">
        <Card>
          <p className="text-sm text-slate-500 dark:text-slate-400">Checking permissions...</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/admin"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Admin Dashboard
          </Link>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Competition Management
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Create contests (visible to players immediately), start/end live sessions, and inspect
            participant registrations.
          </p>
        </div>
      </div>

      {error && (
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
          {error}
        </div>
      )}

      {notice && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Create Competition Form */}
        <Card className="lg:col-span-5">
          <div className="mb-4 flex items-center gap-2">
            <Plus className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Create Competition
            </h2>
          </div>

          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label htmlFor="compTitle" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Title
              </label>
              <input
                id="compTitle"
                type="text"
                required
                minLength={3}
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="Freshmen Coding Sprint 2026"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label htmlFor="compSlug" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Slug
              </label>
              <input
                id="compSlug"
                type="text"
                required
                minLength={3}
                value={slug}
                onChange={(e) => {
                  setSlugEdited(true);
                  setSlug(e.target.value);
                }}
                placeholder="freshmen-coding-sprint-2026"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label htmlFor="compDesc" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Description
              </label>
              <textarea
                id="compDesc"
                required
                minLength={10}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Beginner-friendly individual coding challenge for university students."
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label htmlFor="compRules" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Rules
              </label>
              <textarea
                id="compRules"
                required
                minLength={10}
                rows={2}
                value={rules}
                onChange={(e) => setRules(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label htmlFor="compStart" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Scheduled Start Time
              </label>
              <input
                id="compStart"
                type="datetime-local"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="compDur" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Duration (min)
                </label>
                <input
                  id="compDur"
                  type="number"
                  min={10}
                  max={360}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="compProbDur" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Problem timer (sec)
                </label>
                <input
                  id="compProbDur"
                  type="number"
                  min={60}
                  max={3600}
                  value={problemDurationSeconds}
                  onChange={(e) => setProblemDurationSeconds(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {creating ? "Creating..." : "Create Competition"}
            </button>
          </form>
        </Card>

        {/* Competitions List */}
        <div className="space-y-5 lg:col-span-7">
          {fetching ? (
            <Card>
              <p className="text-sm text-slate-500 dark:text-slate-400">Loading competitions...</p>
            </Card>
          ) : competitions.length === 0 ? (
            <Card>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No competitions created yet. Use the form on the left to create one.
              </p>
            </Card>
          ) : (
            competitions.map((comp) => (
              <Card key={comp.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={STATUS_BADGE[comp.status]}>{comp.status}</Badge>
                      <Badge variant={comp.is_published ? "success" : "neutral"}>
                        {comp.is_published ? "Published" : "Hidden"}
                      </Badge>
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        /{comp.slug}
                      </span>
                    </div>

                    {editingId === comp.id ? (
                      <div className="mt-3 space-y-2">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                        <textarea
                          rows={2}
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                        <textarea
                          rows={4}
                          value={editRules}
                          onChange={(e) => setEditRules(e.target.value)}
                          aria-label="Competition rules"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleSaveEdit(comp.id)}
                            className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium dark:border-slate-700"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <h3 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
                          {comp.title}
                        </h3>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                          {comp.description}
                        </p>
                      </>
                    )}
                  </div>

                  <div className="text-right text-xs text-slate-500 dark:text-slate-400">
                    <div>{comp.duration_minutes} min contest</div>
                    <div>{comp.problem_duration_seconds}s / problem</div>
                    <div className="mt-1 font-semibold text-slate-700 dark:text-slate-200">
                      {comp.registration_count} registered
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => startEditing(comp)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>

                  {comp.status !== "LIVE" && (
                    <button
                      type="button"
                      onClick={() =>
                        token &&
                        runAction(
                          () =>
                            comp.is_published
                              ? adminCompetitionsApi.unpublish(token, comp.id)
                              : adminCompetitionsApi.publish(token, comp.id),
                          comp.is_published
                            ? `Unpublished "${comp.title}".`
                            : `Published "${comp.title}".`,
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {comp.is_published ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Unpublish
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Publish
                        </>
                      )}
                    </button>
                  )}

                  {(comp.status === "DRAFT" || comp.status === "PUBLISHED") && (
                    <button
                      type="button"
                      onClick={() =>
                        token &&
                        runAction(
                          () => adminCompetitionsApi.start(token, comp.id),
                          `Competition "${comp.title}" is now LIVE.`,
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Start Live
                    </button>
                  )}

                  {comp.status === "LIVE" && (
                    <button
                      type="button"
                      onClick={() =>
                        token &&
                        runAction(
                          () => adminCompetitionsApi.end(token, comp.id),
                          `Competition "${comp.title}" has ENDED.`,
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                    >
                      <Square className="h-3.5 w-3.5" />
                      End Contest
                    </button>
                  )}

                  <Link
                    href={`/admin/competitions/${comp.id}/problems`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Problems
                  </Link>
                  <Link
                    href={`/admin/competitions/${comp.id}/integrity`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Integrity
                  </Link>
                  <Link
                    href={`/admin/competitions/${comp.id}/results`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Results
                  </Link>

                  <button
                    type="button"
                    onClick={() => handleViewRegistrations(comp)}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                  >
                    <Users className="h-3.5 w-3.5" />
                    Registrations ({comp.registration_count})
                  </button>

                  {comp.status !== "LIVE" && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(comp)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-950"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </Card>
            ))
          )}

          {/* Registrations Drawer Card */}
          {selectedComp && (
            <Card className="border-indigo-300 dark:border-indigo-800">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Registrations — {selectedComp.title}
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedComp(null)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  Close
                </button>
              </div>
              {loadingRegs ? (
                <p className="text-sm text-slate-500">Loading registrations...</p>
              ) : registrations.length === 0 ? (
                <p className="text-sm text-slate-500">No participants registered yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 uppercase text-slate-500 dark:border-slate-800">
                      <tr>
                        <th className="py-2 pr-3">Participant</th>
                        <th className="py-2 pr-3">University</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">AI warnings</th>
                        <th className="py-2">Remaining</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {registrations.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2 pr-3">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {r.full_name}
                            </div>
                            <div className="font-mono text-slate-500">@{r.username}</div>
                          </td>
                          <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                            {r.university} ({r.class_name})
                          </td>
                          <td className="py-2 pr-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant={r.is_banned ? "danger" : r.status === "IN_PROGRESS" ? "success" : "neutral"}>
                                {r.is_banned ? "BANNED" : r.status}
                              </Badge>
                            </div>
                          </td>
                          <td className="py-2 pr-3">
                            <span
                              className={`font-mono tabular-nums ${
                                r.ai_warnings > 0
                                  ? "font-semibold text-rose-600 dark:text-rose-400"
                                  : "text-slate-600 dark:text-slate-300"
                              }`}
                            >
                              {r.ai_warnings} / 2
                            </span>
                          </td>
                          <td className="py-2 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                            {r.remaining_seconds !== null && r.remaining_seconds !== undefined
                              ? `${Math.floor(r.remaining_seconds / 60)}m ${r.remaining_seconds % 60}s`
                              : "Not started"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
