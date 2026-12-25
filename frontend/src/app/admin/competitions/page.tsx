"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Pencil,
  Play,
  Plus,
  Square,
  Trash2,
  Users,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  PageHeader,
  TableContainer,
  buttonClasses,
} from "@/components/ui";
import { ConfirmDialog } from "@/components/dialog";
import { Input, Textarea } from "@/components/form";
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

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<CompetitionPublic | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Registrations drawer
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

  const handleDelete = async () => {
    if (!token || !deleteTarget) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      await adminCompetitionsApi.remove(token, deleteTarget.id);
      setCompetitions((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      if (selectedComp?.id === deleteTarget.id) setSelectedComp(null);
      setNotice(`Deleted competition "${deleteTarget.title}".`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete the competition.");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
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
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingState message="Checking permissions..." />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        href="/admin"
        className="mb-4 inline-flex items-center gap-1.5 rounded-sm text-xs font-semibold text-brand-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to Admin Dashboard
      </Link>
      <PageHeader
        className="mb-8"
        title="Competition Management"
        description="Create contests (visible to players immediately), start/end live sessions, and inspect participant registrations."
      />

      {error && (
        <Alert variant="danger" className="mb-5">
          {error}
        </Alert>
      )}

      {notice && (
        <Alert variant="success" className="mb-5">
          {notice}
        </Alert>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Create Competition Form */}
        <Card className="lg:col-span-5">
          <div className="mb-4 flex items-center gap-2">
            <Plus className="h-5 w-5 text-brand-fg" aria-hidden="true" />
            <h2 className="type-section-title">Create Competition</h2>
          </div>

          <form onSubmit={handleCreate} className="space-y-4">
            <Input
              id="compTitle"
              type="text"
              label="Title"
              required
              minLength={3}
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="Freshmen Coding Sprint 2026"
            />

            <Input
              id="compSlug"
              type="text"
              label="Slug"
              required
              minLength={3}
              value={slug}
              onChange={(e) => {
                setSlugEdited(true);
                setSlug(e.target.value);
              }}
              placeholder="freshmen-coding-sprint-2026"
              className="font-mono"
            />

            <Textarea
              id="compDesc"
              label="Description"
              required
              minLength={10}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Beginner-friendly individual coding challenge for university students."
            />

            <Textarea
              id="compRules"
              label="Rules"
              required
              minLength={10}
              rows={2}
              value={rules}
              onChange={(e) => setRules(e.target.value)}
            />

            <Input
              id="compStart"
              type="datetime-local"
              label="Scheduled Start Time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />

            <div className="grid grid-cols-2 gap-3">
              <Input
                id="compDur"
                type="number"
                label="Duration (min)"
                min={10}
                max={360}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
              />
              <Input
                id="compProbDur"
                type="number"
                label="Problem timer (sec)"
                min={60}
                max={3600}
                value={problemDurationSeconds}
                onChange={(e) => setProblemDurationSeconds(Number(e.target.value))}
              />
            </div>

            <Button type="submit" fullWidth loading={creating} className="mt-2">
              {creating ? "Creating..." : "Create Competition"}
            </Button>
          </form>
        </Card>

        {/* Competitions List */}
        <div className="space-y-5 lg:col-span-7">
          {fetching ? (
            <Card>
              <LoadingState card={false} message="Loading competitions..." className="py-6" />
            </Card>
          ) : competitions.length === 0 ? (
            <Card>
              <EmptyState
                title="No competitions yet"
                description="Use the form on the left to create one."
              />
            </Card>
          ) : (
            competitions.map((comp) => (
              <Card key={comp.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={STATUS_BADGE[comp.status]}>{comp.status}</Badge>
                      <Badge variant={comp.is_published ? "success" : "neutral"}>
                        {comp.is_published ? "Published" : "Hidden"}
                      </Badge>
                      <span className="font-mono text-xs text-ink-muted">/{comp.slug}</span>
                    </div>

                    {editingId === comp.id ? (
                      <div className="mt-3 space-y-2">
                        <Input
                          type="text"
                          aria-label="Competition title"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                        />
                        <Textarea
                          rows={2}
                          aria-label="Competition description"
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                        />
                        <Textarea
                          rows={4}
                          aria-label="Competition rules"
                          value={editRules}
                          onChange={(e) => setEditRules(e.target.value)}
                        />
                        <div className="flex gap-2">
                          <Button type="button" size="sm" onClick={() => handleSaveEdit(comp.id)}>
                            Save
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setEditingId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <h3 className="mt-2 type-section-title">{comp.title}</h3>
                        <p className="mt-1 type-body">{comp.description}</p>
                      </>
                    )}
                  </div>

                  <div className="text-right text-xs text-ink-muted">
                    <div>{comp.duration_minutes} min contest</div>
                    <div>{comp.problem_duration_seconds}s / problem</div>
                    <div className="mt-1 font-semibold text-ink-secondary">
                      {comp.registration_count} registered
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => startEditing(comp)}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit
                  </Button>

                  {comp.status !== "LIVE" && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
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
                    >
                      {comp.is_published ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          Unpublish
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Publish
                        </>
                      )}
                    </Button>
                  )}

                  {(comp.status === "DRAFT" || comp.status === "PUBLISHED") && (
                    <Button
                      type="button"
                      variant="success"
                      size="sm"
                      onClick={() =>
                        token &&
                        runAction(
                          () => adminCompetitionsApi.start(token, comp.id),
                          `Competition "${comp.title}" is now LIVE.`,
                        )
                      }
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Start Live
                    </Button>
                  )}

                  {comp.status === "LIVE" && (
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={() =>
                        token &&
                        runAction(
                          () => adminCompetitionsApi.end(token, comp.id),
                          `Competition "${comp.title}" has ENDED.`,
                        )
                      }
                    >
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      End Contest
                    </Button>
                  )}

                  <Link
                    href={`/admin/competitions/${comp.id}/problems`}
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                  >
                    Problems
                  </Link>
                  <Link
                    href={`/admin/competitions/${comp.id}/integrity`}
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                  >
                    Integrity
                  </Link>
                  <Link
                    href={`/admin/competitions/${comp.id}/results`}
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                  >
                    Results
                  </Link>

                  <Button
                    type="button"
                    variant="brandSoft"
                    size="sm"
                    onClick={() => handleViewRegistrations(comp)}
                  >
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    Registrations ({comp.registration_count})
                  </Button>

                  {comp.status !== "LIVE" && (
                    <Button
                      type="button"
                      variant="dangerSoft"
                      size="sm"
                      onClick={() => setDeleteTarget(comp)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete
                    </Button>
                  )}
                </div>
              </Card>
            ))
          )}

          {/* Registrations Drawer Card */}
          {selectedComp && (
            <Card className="border-brand-soft-border">
              <div className="mb-3 flex items-start justify-between gap-3">
                <h3 className="type-card-title">Registrations — {selectedComp.title}</h3>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedComp(null)}
                >
                  Close
                </Button>
              </div>
              {loadingRegs ? (
                <LoadingState card={false} message="Loading registrations..." className="py-6" />
              ) : registrations.length === 0 ? (
                <EmptyState
                  title="No participants registered yet"
                  description="Registrations will appear here as participants join."
                />
              ) : (
                <TableContainer className="sm:mx-0 sm:px-0">
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead className="border-b border-line uppercase text-ink-muted">
                      <tr>
                        <th scope="col" className="py-2 pr-3 font-semibold">
                          Participant
                        </th>
                        <th scope="col" className="py-2 pr-3 font-semibold">
                          University
                        </th>
                        <th scope="col" className="py-2 pr-3 font-semibold">
                          Status
                        </th>
                        <th scope="col" className="py-2 pr-3 font-semibold">
                          AI warnings
                        </th>
                        <th scope="col" className="py-2 font-semibold">
                          Remaining
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {registrations.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-ink">{r.full_name}</div>
                            <div className="font-mono text-ink-muted">@{r.username}</div>
                          </td>
                          <td className="py-2.5 pr-3 text-ink-secondary">
                            {r.university} ({r.class_name})
                          </td>
                          <td className="py-2.5 pr-3">
                            <Badge
                              variant={
                                r.is_banned
                                  ? "danger"
                                  : r.status === "IN_PROGRESS"
                                    ? "success"
                                    : "neutral"
                              }
                            >
                              {r.is_banned ? "BANNED" : r.status}
                            </Badge>
                          </td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`font-mono tabular-nums ${
                                r.ai_warnings > 0
                                  ? "font-semibold text-danger-fg"
                                  : "text-ink-secondary"
                              }`}
                            >
                              {r.ai_warnings} / 2
                            </span>
                          </td>
                          <td className="py-2.5 font-mono tabular-nums text-ink">
                            {r.remaining_seconds !== null && r.remaining_seconds !== undefined
                              ? `${Math.floor(r.remaining_seconds / 60)}m ${r.remaining_seconds % 60}s`
                              : "Not started"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableContainer>
              )}
            </Card>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title={deleteTarget ? `Delete "${deleteTarget.title}" permanently?` : "Delete competition"}
        description="This removes its problems, registrations, submissions, progress, leaderboard, and integrity events. Audit logs are kept. This cannot be undone."
        confirmLabel={deleting ? "Deleting..." : "Delete competition"}
        loading={deleting}
      >
        <Alert variant="warning">This action cannot be undone.</Alert>
      </ConfirmDialog>
    </div>
  );
}
