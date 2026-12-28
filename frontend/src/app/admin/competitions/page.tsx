"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  ChevronRight,
  Eye,
  EyeOff,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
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
  Skeleton,
  TableContainer,
  buttonClasses,
} from "@/components/ui";
import { ConfirmDialog, Dialog } from "@/components/dialog";
import { Input, Textarea } from "@/components/form";
import {
  ADMIN_COMPETITION_STATUS,
  AdminBreadcrumbs,
  AdminCompetitionStatusBadges,
} from "@/components/admin-chrome";
import { adminCompetitionsApi, ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  formatCompetitionDateTime,
  formatDurationMinutes,
  formatProblemWindow,
} from "@/lib/competition-display";
import { useAuth } from "@/lib/auth-context";
import type {
  CompetitionPublic,
  CompetitionStatus,
  RegistrationAdminItem,
} from "@/types/competition";

const DEFAULT_RULES =
  "Individual competition. 90-minute timer. Problems unlock sequentially. " +
  "Each problem starts at 500 points and decreases by 100 points per minute. " +
  "Copy and paste is disabled in the code editor. AI-generated code and invisible AI watermark " +
  "characters are not allowed: the first detection is a warning, and a second detection bans you " +
  "from the competition.";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type StatusFilter = "ALL" | CompetitionStatus;
type LifecycleAction = "publish" | "unpublish" | "start" | "end";

interface CompetitionFormErrors {
  title?: string;
  slug?: string;
  description?: string;
  rules?: string;
  startTime?: string;
  durationMinutes?: string;
  problemDurationSeconds?: string;
}

const CREATE_FIELD_IDS: Array<[keyof CompetitionFormErrors, string]> = [
  ["title", "compTitle"],
  ["slug", "compSlug"],
  ["description", "compDesc"],
  ["rules", "compRules"],
  ["startTime", "compStart"],
  ["durationMinutes", "compDur"],
  ["problemDurationSeconds", "compProbDur"],
];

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

function parseNumericInput(raw: string): number {
  if (raw.trim() === "") return Number.NaN;
  return Number(raw);
}

function focusFirstInvalidField<K extends string>(
  errors: Partial<Record<K, string>>,
  fieldIds: Array<[K, string]>,
) {
  const first = fieldIds.find(([key]) => Boolean(errors[key]));
  if (!first) return;
  window.requestAnimationFrame(() => {
    document.getElementById(first[1])?.focus();
  });
}

function validateTextFields(input: {
  title: string;
  description: string;
  rules: string;
}): CompetitionFormErrors {
  const errors: CompetitionFormErrors = {};
  const title = input.title.trim();
  if (!title) {
    errors.title = "Title is required.";
  } else if (title.length < 3) {
    errors.title = "Title must be at least 3 characters.";
  } else if (title.length > 160) {
    errors.title = "Title must be 160 characters or fewer.";
  }

  const description = input.description.trim();
  if (!description) {
    errors.description = "Description is required.";
  } else if (description.length < 10) {
    errors.description = "Description must be at least 10 characters.";
  } else if (description.length > 5000) {
    errors.description = "Description must be 5,000 characters or fewer.";
  }

  const rules = input.rules.trim();
  if (!rules) {
    errors.rules = "Rules are required.";
  } else if (rules.length < 10) {
    errors.rules = "Rules must be at least 10 characters.";
  } else if (rules.length > 10000) {
    errors.rules = "Rules must be 10,000 characters or fewer.";
  }

  return errors;
}

function lifecycleCopy(kind: LifecycleAction, competition: CompetitionPublic) {
  switch (kind) {
    case "publish":
      return {
        title: `Publish "${competition.title}"?`,
        description:
          "The competition becomes visible to participants and can open for registration.",
        confirmLabel: "Publish competition",
        variant: "primary" as const,
        warning: null as string | null,
      };
    case "unpublish":
      return {
        title: `Unpublish "${competition.title}"?`,
        description:
          "Participants will no longer see this competition. Existing registrations, problems, and results are kept.",
        confirmLabel: "Unpublish competition",
        variant: "danger" as const,
        warning:
          competition.status === "ENDED"
            ? "This competition is ended. Unpublishing hides it from participants while keeping its history."
            : "You can publish it again later while it is not live.",
      };
    case "start":
      return {
        title: `Start "${competition.title}" live?`,
        description:
          "The competition becomes LIVE immediately. Registered participants can start or resume their sessions.",
        confirmLabel: "Start competition",
        variant: "primary" as const,
        warning: "Ended competitions cannot be restarted, so start only when you are ready.",
      };
    case "end":
    default:
      return {
        title: `End "${competition.title}"?`,
        description:
          "This immediately ends the live contest for all participants and stops active sessions.",
        confirmLabel: "End contest",
        variant: "danger" as const,
        warning: "Ended competitions cannot be restarted.",
      };
  }
}

function registrationStatusBadge(item: RegistrationAdminItem): {
  label: string;
  variant: "neutral" | "brand" | "success" | "danger";
  dot?: boolean;
} {
  if (item.is_banned) return { label: "Banned", variant: "danger", dot: true };
  if (item.status === "IN_PROGRESS") return { label: "In progress", variant: "brand", dot: true };
  if (item.status === "COMPLETED") return { label: "Completed", variant: "success" };
  return { label: "Registered", variant: "neutral" };
}

function formatRemaining(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "Not started";
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}m ${safe % 60}s`;
}

export default function AdminCompetitionsPage() {
  const router = useRouter();
  const { user, token, loading } = useAuth();

  const [competitions, setCompetitions] = useState<CompetitionPublic[]>([]);
  const [fetching, setFetching] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");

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
  const [createErrors, setCreateErrors] = useState<CompetitionFormErrors>({});
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editRules, setEditRules] = useState("");
  const [editErrors, setEditErrors] = useState<CompetitionFormErrors>({});
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Lifecycle confirmation
  const [confirmAction, setConfirmAction] = useState<{
    kind: LifecycleAction;
    competition: CompetitionPublic;
  } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<CompetitionPublic | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Registrations dialog
  const [regsComp, setRegsComp] = useState<CompetitionPublic | null>(null);
  const [registrations, setRegistrations] = useState<RegistrationAdminItem[]>([]);
  const [regsLoading, setRegsLoading] = useState(false);
  const [regsError, setRegsError] = useState<string | null>(null);
  const [regsQuery, setRegsQuery] = useState("");

  const loadSeq = useRef(0);
  const regsSeq = useRef(0);

  const isStaff = user?.role === "ADMIN" || user?.role === "ORGANIZER";

  const loadCompetitions = useCallback(
    async (silent = false) => {
      if (!token || !isStaff) return;
      const seq = ++loadSeq.current;
      if (silent) setRefreshing(true);
      else setFetching(true);
      setLoadError(null);
      try {
        const res = await adminCompetitionsApi.list(token);
        if (seq !== loadSeq.current) return;
        setCompetitions(res.items);
      } catch (err) {
        if (seq !== loadSeq.current) return;
        setLoadError(err instanceof ApiError ? err.message : "Failed to load competitions.");
      } finally {
        if (seq === loadSeq.current) {
          setFetching(false);
          setRefreshing(false);
        }
      }
    },
    [token, isStaff],
  );

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    } else if (!loading && user && !isStaff) {
      router.replace("/dashboard");
    }
  }, [loading, user, isStaff, router]);

  useEffect(() => {
    if (token && isStaff) void loadCompetitions();
  }, [token, isStaff, loadCompetitions]);

  const clearCreateFieldError = (field: keyof CompetitionFormErrors) => {
    setCreateErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleTitleChange = (value: string) => {
    setTitle(value);
    clearCreateFieldError("title");
    if (!slugEdited) {
      setSlug(slugify(value));
      clearCreateFieldError("slug");
    }
  };

  const validateCreate = (): CompetitionFormErrors => {
    const errors = validateTextFields({ title, description, rules });

    const cleanedSlug = slug.trim().toLowerCase();
    if (!cleanedSlug) {
      errors.slug = "Slug is required.";
    } else if (cleanedSlug.length < 3) {
      errors.slug = "Slug must be at least 3 characters.";
    } else if (cleanedSlug.length > 80) {
      errors.slug = "Slug must be 80 characters or fewer.";
    } else if (!SLUG_PATTERN.test(cleanedSlug)) {
      errors.slug =
        "Use lowercase letters, numbers, and hyphens only (no leading, trailing, or repeated hyphens).";
    }

    if (!startTime) {
      errors.startTime = "Choose a scheduled start time.";
    } else if (Number.isNaN(new Date(startTime).getTime())) {
      errors.startTime = "Enter a valid start date and time.";
    }

    if (!Number.isInteger(durationMinutes) || durationMinutes < 10 || durationMinutes > 360) {
      errors.durationMinutes = "Enter a whole number from 10 to 360.";
    }
    if (
      !Number.isInteger(problemDurationSeconds) ||
      problemDurationSeconds < 60 ||
      problemDurationSeconds > 3600
    ) {
      errors.problemDurationSeconds = "Enter a whole number from 60 to 3600.";
    }
    return errors;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || creating) return;
    setCreateError(null);
    setNotice(null);
    const errors = validateCreate();
    setCreateErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstInvalidField(errors, CREATE_FIELD_IDS);
      return;
    }
    setCreating(true);
    try {
      const created = await adminCompetitionsApi.create(token, {
        title: title.trim(),
        slug: slug.trim().toLowerCase(),
        description: description.trim(),
        rules: rules.trim(),
        start_time: new Date(startTime).toISOString(),
        duration_minutes: durationMinutes,
        problem_duration_seconds: problemDurationSeconds,
      });
      setCompetitions((prev) => [created, ...prev]);
      setTitle("");
      setSlug("");
      setSlugEdited(false);
      setDescription("");
      setCreateErrors({});
      setStatusFilter("ALL");
      setNotice(`Created competition "${created.title}". Players can see it and join right away.`);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Failed to create competition.";
      setCreateError(message);
      if (/slug/i.test(message)) {
        setCreateErrors((prev) => ({ ...prev, slug: message }));
      } else if (/title/i.test(message)) {
        setCreateErrors((prev) => ({ ...prev, title: message }));
      } else if (/description/i.test(message)) {
        setCreateErrors((prev) => ({ ...prev, description: message }));
      } else if (/rules/i.test(message)) {
        setCreateErrors((prev) => ({ ...prev, rules: message }));
      }
    } finally {
      setCreating(false);
    }
  };

  const startEditing = (comp: CompetitionPublic) => {
    setEditingId(comp.id);
    setEditTitle(comp.title);
    setEditDescription(comp.description);
    setEditRules(comp.rules);
    setEditErrors({});
    setEditError(null);
    setNotice(null);
  };

  const cancelEditing = () => {
    if (savingEdit) return;
    setEditingId(null);
    setEditErrors({});
    setEditError(null);
  };

  const handleSaveEdit = async (compId: string) => {
    if (!token || savingEdit) return;
    setEditError(null);
    setNotice(null);
    const errors = validateTextFields({
      title: editTitle,
      description: editDescription,
      rules: editRules,
    });
    setEditErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstInvalidField(errors, [
        ["title", `edit-title-${compId}`],
        ["description", `edit-description-${compId}`],
        ["rules", `edit-rules-${compId}`],
      ]);
      return;
    }
    setSavingEdit(true);
    try {
      const updated = await adminCompetitionsApi.update(token, compId, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        rules: editRules.trim(),
      });
      setCompetitions((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setEditingId(null);
      setEditErrors({});
      setNotice("Competition details updated.");
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : "Failed to update competition details.");
    } finally {
      setSavingEdit(false);
    }
  };

  const openLifecycleConfirm = (kind: LifecycleAction, comp: CompetitionPublic) => {
    setConfirmError(null);
    setConfirmAction({ kind, competition: comp });
  };

  const runLifecycleAction = async () => {
    if (!token || !confirmAction || actionLoading) return;
    const { kind, competition } = confirmAction;
    setActionLoading(true);
    setConfirmError(null);
    setNotice(null);
    try {
      let updated: CompetitionPublic;
      let message: string;
      if (kind === "publish") {
        updated = await adminCompetitionsApi.publish(token, competition.id);
        message = `Published "${updated.title}".`;
      } else if (kind === "unpublish") {
        updated = await adminCompetitionsApi.unpublish(token, competition.id);
        message = `Unpublished "${updated.title}".`;
      } else if (kind === "start") {
        updated = await adminCompetitionsApi.start(token, competition.id);
        message = `"${updated.title}" is now LIVE.`;
      } else {
        updated = await adminCompetitionsApi.end(token, competition.id);
        message = `"${updated.title}" has ENDED.`;
      }
      setCompetitions((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setConfirmAction(null);
      setNotice(message);
    } catch (err) {
      setConfirmError(err instanceof ApiError ? err.message : "The action failed. Try again.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!token || !deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    setNotice(null);
    const target = deleteTarget;
    try {
      await adminCompetitionsApi.remove(token, target.id);
      setCompetitions((prev) => prev.filter((c) => c.id !== target.id));
      if (editingId === target.id) {
        setEditingId(null);
        setEditErrors({});
        setEditError(null);
      }
      if (regsComp?.id === target.id) {
        regsSeq.current += 1;
        setRegsComp(null);
      }
      setDeleteTarget(null);
      setNotice(`Deleted competition "${target.title}".`);
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : "Failed to delete the competition.");
    } finally {
      setDeleting(false);
    }
  };

  const fetchRegistrations = useCallback(
    async (comp: CompetitionPublic) => {
      if (!token) return;
      const seq = ++regsSeq.current;
      setRegsLoading(true);
      setRegsError(null);
      try {
        const res = await adminCompetitionsApi.registrations(token, comp.id);
        if (seq !== regsSeq.current) return;
        setRegistrations(res.items);
      } catch (err) {
        if (seq !== regsSeq.current) return;
        setRegsError(err instanceof ApiError ? err.message : "Failed to load registrations.");
      } finally {
        if (seq === regsSeq.current) setRegsLoading(false);
      }
    },
    [token],
  );

  const openRegistrations = (comp: CompetitionPublic) => {
    setRegsComp(comp);
    setRegistrations([]);
    setRegsQuery("");
    setRegsError(null);
    void fetchRegistrations(comp);
  };

  const closeRegistrations = () => {
    if (regsLoading) {
      regsSeq.current += 1;
      setRegsLoading(false);
    }
    setRegsComp(null);
    setRegsError(null);
    setRegsQuery("");
  };

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      ALL: competitions.length,
      DRAFT: 0,
      PUBLISHED: 0,
      LIVE: 0,
      ENDED: 0,
    };
    for (const comp of competitions) counts[comp.status] += 1;
    return counts;
  }, [competitions]);

  const filteredCompetitions = useMemo(
    () =>
      statusFilter === "ALL"
        ? competitions
        : competitions.filter((comp) => comp.status === statusFilter),
    [competitions, statusFilter],
  );

  const filteredRegistrations = useMemo(() => {
    const query = regsQuery.trim().toLowerCase();
    if (!query) return registrations;
    return registrations.filter((item) =>
      [item.full_name, item.username, item.email, item.university, item.class_name].some((value) =>
        value.toLowerCase().includes(query),
      ),
    );
  }, [registrations, regsQuery]);

  if (loading || !user || !isStaff) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingState message={loading ? "Checking permissions..." : "Redirecting..."} />
      </div>
    );
  }

  const createFirstErrorId = CREATE_FIELD_IDS.find(([key]) => Boolean(createErrors[key]))?.[1];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <AdminBreadcrumbs
        items={[{ label: "Admin", href: "/admin" }, { label: "Competitions" }]}
      />
      <PageHeader
        className="mb-6"
        title="Competition Management"
        description="Create contests, control publication and live sessions, and inspect participant registrations."
        actions={
          <Button
            type="button"
            variant="secondary"
            loading={refreshing}
            disabled={fetching || refreshing}
            onClick={() => void loadCompetitions(true)}
          >
            {!refreshing && <RefreshCw className="h-4 w-4" aria-hidden="true" />}
            Refresh
          </Button>
        }
      />

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Create Competition Form */}
        <Card className="min-w-0 lg:col-span-5" padding="none">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-soft text-brand-fg">
                <Plus className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="type-section-title">Create competition</h2>
            </div>
            <p className="mt-2 type-body-sm">
              New competitions are created as published and visible to participants right away.
            </p>
          </div>

          <form onSubmit={handleCreate} noValidate className="space-y-4 px-5 py-5 sm:px-6">
            {createError && (
              <Alert variant="danger" title="Could not create competition">
                {createError}
              </Alert>
            )}

            <Input
              id="compTitle"
              type="text"
              label="Title"
              required
              minLength={3}
              maxLength={160}
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              error={createErrors.title}
              placeholder="Freshmen Coding Sprint 2026"
            />

            <Input
              id="compSlug"
              type="text"
              label="Slug"
              required
              minLength={3}
              maxLength={80}
              value={slug}
              onChange={(e) => {
                setSlugEdited(true);
                setSlug(e.target.value);
                clearCreateFieldError("slug");
              }}
              error={createErrors.slug}
              hint="Lowercase letters, numbers, and hyphens only. Used in the public URL."
              placeholder="freshmen-coding-sprint-2026"
              className="font-mono"
            />

            <Textarea
              id="compDesc"
              label="Description"
              required
              minLength={10}
              maxLength={5000}
              rows={3}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                clearCreateFieldError("description");
              }}
              error={createErrors.description}
              placeholder="Beginner-friendly individual coding challenge for university students."
            />

            <Textarea
              id="compRules"
              label="Rules"
              required
              minLength={10}
              maxLength={10000}
              rows={5}
              value={rules}
              onChange={(e) => {
                setRules(e.target.value);
                clearCreateFieldError("rules");
              }}
              error={createErrors.rules}
              hint="Shown to participants before they register."
            />

            <Input
              id="compStart"
              type="datetime-local"
              label="Scheduled start time"
              required
              value={startTime}
              onChange={(e) => {
                setStartTime(e.target.value);
                clearCreateFieldError("startTime");
              }}
              error={createErrors.startTime}
              hint="Uses your local timezone; stored in UTC."
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                id="compDur"
                type="number"
                label="Contest duration (min)"
                required
                min={10}
                max={360}
                value={Number.isNaN(durationMinutes) ? "" : durationMinutes}
                onChange={(e) => {
                  setDurationMinutes(parseNumericInput(e.target.value));
                  clearCreateFieldError("durationMinutes");
                }}
                error={createErrors.durationMinutes}
                hint="10–360 minutes"
              />
              <Input
                id="compProbDur"
                type="number"
                label="Problem timer (sec)"
                required
                min={60}
                max={3600}
                value={Number.isNaN(problemDurationSeconds) ? "" : problemDurationSeconds}
                onChange={(e) => {
                  setProblemDurationSeconds(parseNumericInput(e.target.value));
                  clearCreateFieldError("problemDurationSeconds");
                }}
                error={createErrors.problemDurationSeconds}
                hint="60–3600 seconds per problem"
              />
            </div>

            <Button
              type="submit"
              fullWidth
              loading={creating}
              className="mt-1"
              disabled={creating}
            >
              {creating ? "Creating competition..." : "Create Competition"}
            </Button>
            {createFirstErrorId && (
              <p className="text-center text-xs text-ink-muted" role="status">
                Fix the highlighted fields above to create the competition.
              </p>
            )}
          </form>
        </Card>

        {/* Competitions List */}
        <div className="min-w-0 space-y-4 lg:col-span-7">
          {notice && (
            <Alert variant="success" title="Saved">
              {notice}
            </Alert>
          )}

          {loadError && competitions.length > 0 && (
            <Alert variant="danger" title="Could not load competitions">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>{loadError}</span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={refreshing}
                  onClick={() => void loadCompetitions(true)}
                >
                  Retry
                </Button>
              </div>
            </Alert>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="type-section-title">Competitions</h2>
              <p className="mt-0.5 type-body-sm" aria-live="polite">
                {fetching
                  ? "Loading competitions..."
                  : `Showing ${filteredCompetitions.length} of ${competitions.length} competition${competitions.length === 1 ? "" : "s"}`}
              </p>
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter competitions by status"
            className="flex flex-wrap items-center gap-2"
          >
            {(
              [
                ["ALL", "All"],
                ["DRAFT", ADMIN_COMPETITION_STATUS.DRAFT.label],
                ["PUBLISHED", ADMIN_COMPETITION_STATUS.PUBLISHED.label],
                ["LIVE", ADMIN_COMPETITION_STATUS.LIVE.label],
                ["ENDED", ADMIN_COMPETITION_STATUS.ENDED.label],
              ] as Array<[StatusFilter, string]>
            ).map(([value, label]) => {
              const active = statusFilter === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(value)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
                    active
                      ? "border-brand-soft-border bg-brand-soft text-brand-fg"
                      : "border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink",
                  )}
                >
                  {label}
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 font-mono text-[11px] tabular-nums",
                      active ? "bg-surface/70 text-brand-fg" : "bg-surface-muted text-ink-muted",
                    )}
                  >
                    {statusCounts[value]}
                  </span>
                </button>
              );
            })}
          </div>

          {fetching ? (
            Array.from({ length: 2 }).map((_, index) => (
              <Card key={index} aria-hidden="true">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex gap-2">
                      <Skeleton className="h-6 w-24" rounded="rounded-full" />
                      <Skeleton className="h-6 w-40" rounded="rounded-full" />
                    </div>
                    <Skeleton className="h-5 w-2/3" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-4/5" />
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                  <Skeleton className="h-8 w-20" />
                  <Skeleton className="h-8 w-24" />
                  <Skeleton className="h-8 w-28" />
                </div>
              </Card>
            ))
          ) : loadError && competitions.length === 0 ? (
            <Card>
              <EmptyState
                icon={<RefreshCw className="h-5 w-5" aria-hidden="true" />}
                title="Competitions could not be loaded"
                description="Check the connection and try again."
                action={
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={refreshing}
                    onClick={() => void loadCompetitions(true)}
                  >
                    Retry
                  </Button>
                }
              />
            </Card>
          ) : competitions.length === 0 ? (
            <Card>
              <EmptyState
                icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
                title="No competitions yet"
                description="Use the form to create the first competition. It will be visible to participants immediately."
              />
            </Card>
          ) : filteredCompetitions.length === 0 ? (
            <Card>
              <EmptyState
                icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
                title={`No ${statusFilter === "ALL" ? "" : ADMIN_COMPETITION_STATUS[statusFilter].label.toLowerCase()} competitions`}
                description="Try another status filter to see the rest of the competitions."
                action={
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setStatusFilter("ALL")}
                  >
                    Show all competitions
                  </Button>
                }
              />
            </Card>
          ) : (
            filteredCompetitions.map((comp) => {
              const isEditing = editingId === comp.id;
              return (
                <Card
                  key={comp.id}
                  className={cn(
                    "min-w-0",
                    comp.status === "LIVE" && "border-success-border",
                    comp.status === "PUBLISHED" && "border-brand-soft-border",
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <AdminCompetitionStatusBadges competition={comp} />
                        <span className="font-mono text-xs text-ink-muted">/{comp.slug}</span>
                      </div>

                      {isEditing ? (
                        <form
                          aria-label={`Edit ${comp.title}`}
                          noValidate
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSaveEdit(comp.id);
                          }}
                          className="mt-3 space-y-3"
                        >
                          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                            Editing competition details
                          </p>
                          <Input
                            id={`edit-title-${comp.id}`}
                            type="text"
                            label="Title"
                            required
                            minLength={3}
                            maxLength={160}
                            value={editTitle}
                            error={editErrors.title}
                            onChange={(e) => {
                              setEditTitle(e.target.value);
                              setEditErrors((prev) => ({ ...prev, title: undefined }));
                            }}
                          />
                          <Textarea
                            id={`edit-description-${comp.id}`}
                            label="Description"
                            required
                            minLength={10}
                            maxLength={5000}
                            rows={3}
                            value={editDescription}
                            error={editErrors.description}
                            onChange={(e) => {
                              setEditDescription(e.target.value);
                              setEditErrors((prev) => ({ ...prev, description: undefined }));
                            }}
                          />
                          <Textarea
                            id={`edit-rules-${comp.id}`}
                            label="Rules"
                            required
                            minLength={10}
                            maxLength={10000}
                            rows={4}
                            value={editRules}
                            error={editErrors.rules}
                            onChange={(e) => {
                              setEditRules(e.target.value);
                              setEditErrors((prev) => ({ ...prev, rules: undefined }));
                            }}
                          />
                          {editError && (
                            <Alert variant="danger" title="Could not save changes">
                              {editError}
                            </Alert>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="submit"
                              size="sm"
                              loading={savingEdit}
                              disabled={savingEdit}
                            >
                              {savingEdit ? "Saving..." : "Save changes"}
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={savingEdit}
                              onClick={cancelEditing}
                            >
                              Cancel
                            </Button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <h3 className="mt-2 break-words type-section-title">{comp.title}</h3>
                          <p className="mt-1 whitespace-pre-line break-words type-body">
                            {comp.description}
                          </p>
                          {comp.rules && (
                            <details className="mt-2 rounded-lg border border-line bg-surface-muted/40 px-3 py-2">
                              <summary className="cursor-pointer rounded-sm text-xs font-semibold text-ink-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface">
                                View rules
                              </summary>
                              <p className="mt-2 whitespace-pre-line break-words text-xs leading-relaxed text-ink-secondary">
                                {comp.rules}
                              </p>
                            </details>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 sm:grid-cols-4">
                    <div className="min-w-0">
                      <dt className="type-label">Starts</dt>
                      <dd className="mt-1 text-sm font-medium text-ink">
                        {formatCompetitionDateTime(comp.start_time)}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="type-label">Contest duration</dt>
                      <dd className="mt-1 text-sm font-medium text-ink">
                        {formatDurationMinutes(comp.duration_minutes)}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="type-label">Problem timer</dt>
                      <dd className="mt-1 text-sm font-medium text-ink">
                        {formatProblemWindow(comp.problem_duration_seconds)}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="type-label">Registrations</dt>
                      <dd className="mt-1 text-sm font-medium text-ink">
                        {comp.registration_count} registered
                      </dd>
                    </div>
                  </dl>

                  {!isEditing && (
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
                            openLifecycleConfirm(comp.is_published ? "unpublish" : "publish", comp)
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
                          onClick={() => openLifecycleConfirm("start", comp)}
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
                          onClick={() => openLifecycleConfirm("end", comp)}
                        >
                          <Square className="h-3.5 w-3.5" aria-hidden="true" />
                          End Contest
                        </Button>
                      )}

                      <Link
                        href={`/admin/competitions/${comp.id}/problems`}
                        aria-label={`Problems for ${comp.title}`}
                        className={buttonClasses({ variant: "secondary", size: "sm" })}
                      >
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        Problems
                      </Link>
                      <Link
                        href={`/admin/competitions/${comp.id}/integrity`}
                        aria-label={`Integrity review for ${comp.title}`}
                        className={buttonClasses({ variant: "secondary", size: "sm" })}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Integrity
                      </Link>
                      <Link
                        href={`/admin/competitions/${comp.id}/results`}
                        aria-label={`Results for ${comp.title}`}
                        className={buttonClasses({ variant: "secondary", size: "sm" })}
                      >
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        Results
                      </Link>

                      <Button
                        type="button"
                        variant="brandSoft"
                        size="sm"
                        onClick={() => openRegistrations(comp)}
                      >
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                        Registrations ({comp.registration_count})
                      </Button>

                      {comp.status !== "LIVE" && (
                        <Button
                          type="button"
                          variant="dangerSoft"
                          size="sm"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(comp);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </Button>
                      )}
                    </div>
                  )}
                </Card>
              );
            })
          )}
        </div>
      </div>

      {/* Lifecycle confirmation dialog (publish, unpublish, start, end) */}
      <ConfirmDialog
        open={confirmAction !== null}
        onClose={() => {
          if (actionLoading) return;
          setConfirmAction(null);
          setConfirmError(null);
        }}
        onConfirm={() => void runLifecycleAction()}
        title={confirmAction ? lifecycleCopy(confirmAction.kind, confirmAction.competition).title : "Confirm action"}
        description={
          confirmAction ? lifecycleCopy(confirmAction.kind, confirmAction.competition).description : undefined
        }
        confirmLabel={
          confirmAction
            ? lifecycleCopy(confirmAction.kind, confirmAction.competition).confirmLabel
            : "Confirm"
        }
        variant={confirmAction ? lifecycleCopy(confirmAction.kind, confirmAction.competition).variant : "primary"}
        loading={actionLoading}
      >
        {confirmAction && (
          <div className="space-y-3">
            <AdminCompetitionStatusBadges competition={confirmAction.competition} />
            {lifecycleCopy(confirmAction.kind, confirmAction.competition).warning && (
              <Alert
                variant={confirmAction.kind === "end" ? "danger" : "warning"}
              >
                {lifecycleCopy(confirmAction.kind, confirmAction.competition).warning}
              </Alert>
            )}
            {confirmError && <Alert variant="danger">{confirmError}</Alert>}
          </div>
        )}
      </ConfirmDialog>

      {/* Delete confirmation dialog */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          if (deleting) return;
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={() => void handleDelete()}
        title={
          deleteTarget
            ? `Delete "${deleteTarget.title}" permanently?`
            : "Delete competition"
        }
        description="This removes its problems, registrations, submissions, progress, leaderboard, and integrity events. Audit logs are kept."
        confirmLabel={deleting ? "Deleting..." : "Delete competition"}
        loading={deleting}
      >
        <div className="space-y-3">
          <Alert variant="warning">This action cannot be undone.</Alert>
          {deleteError && <Alert variant="danger">{deleteError}</Alert>}
        </div>
      </ConfirmDialog>

      {/* Registrations dialog */}
      <Dialog
        open={regsComp !== null}
        onClose={closeRegistrations}
        title={regsComp ? `Registrations — ${regsComp.title}` : "Registrations"}
        description="Participant registration status, remaining time, and AI warning progress (two detections ban a participant from this competition)."
        size="xl"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              loading={regsLoading}
              disabled={!regsComp || regsLoading}
              onClick={() => regsComp && void fetchRegistrations(regsComp)}
            >
              {!regsLoading && <RefreshCw className="h-4 w-4" aria-hidden="true" />}
              Refresh
            </Button>
            <Button type="button" variant="secondary" onClick={closeRegistrations}>
              Close
            </Button>
          </>
        }
      >
        {regsComp && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <Input
                id="registrations-filter"
                type="search"
                label="Filter registrations"
                placeholder="Name, username, email, university, or class"
                value={regsQuery}
                onChange={(e) => setRegsQuery(e.target.value)}
                containerClassName="min-w-[220px] flex-1"
              />
              <p className="pb-2.5 text-xs text-ink-muted" aria-live="polite">
                {regsLoading
                  ? "Loading registrations..."
                  : regsError && registrations.length === 0
                    ? "Registrations unavailable"
                    : `Showing ${filteredRegistrations.length} of ${registrations.length} registration${registrations.length === 1 ? "" : "s"}`}
              </p>
            </div>

            {regsError && (
              <Alert variant="danger" title="Could not load registrations">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span>{regsError}</span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={regsLoading}
                    onClick={() => void fetchRegistrations(regsComp)}
                  >
                    Retry
                  </Button>
                </div>
              </Alert>
            )}

            {regsLoading ? (
              <div role="status" aria-label="Loading registrations" className="space-y-2">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div
                    key={index}
                    aria-hidden="true"
                    className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_110px_80px_80px] items-center gap-3 rounded-xl border border-line px-3 py-3"
                  >
                    <div className="space-y-1.5">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="h-6 w-20" rounded="rounded-full" />
                    <Skeleton className="h-4 w-12" />
                    <Skeleton className="h-4 w-14" />
                  </div>
                ))}
                <span className="sr-only">Loading registrations...</span>
              </div>
            ) : registrations.length === 0 && regsError ? (
              <EmptyState
                icon={<RefreshCw className="h-5 w-5" aria-hidden="true" />}
                title="Registrations could not be loaded"
                description="Use Retry above to load participant registrations."
              />
            ) : registrations.length === 0 ? (
              <EmptyState
                icon={<Users className="h-5 w-5" aria-hidden="true" />}
                title="No participants registered yet"
                description="Registrations will appear here as participants join this competition."
              />
            ) : filteredRegistrations.length === 0 ? (
              <EmptyState
                icon={<Users className="h-5 w-5" aria-hidden="true" />}
                title="No matching registrations"
                description="Try a different name, username, email, university, or class."
                action={
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setRegsQuery("")}
                  >
                    Clear filter
                  </Button>
                }
              />
            ) : (
              <TableContainer ariaLabel="Competition registrations">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <caption className="sr-only">
                    Registrations for {regsComp.title}
                  </caption>
                  <thead className="border-b border-line uppercase text-ink-muted">
                    <tr>
                      <th scope="col" className="py-2.5 pr-3 font-semibold">
                        Participant
                      </th>
                      <th scope="col" className="py-2.5 pr-3 font-semibold">
                        University / class
                      </th>
                      <th scope="col" className="py-2.5 pr-3 font-semibold">
                        Status
                      </th>
                      <th scope="col" className="py-2.5 pr-3 font-semibold">
                        AI warnings
                      </th>
                      <th scope="col" className="py-2.5 font-semibold">
                        Remaining
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredRegistrations.map((item) => {
                      const badge = registrationStatusBadge(item);
                      return (
                        <tr key={item.id} className="align-top">
                          <td className="py-3 pr-3">
                            <div className="font-semibold text-ink">{item.full_name}</div>
                            <div className="break-all font-mono text-ink-muted">@{item.username}</div>
                            <div className="break-all text-ink-muted">{item.email}</div>
                          </td>
                          <td className="py-3 pr-3 text-ink-secondary">
                            <div className="break-words">{item.university}</div>
                            <div className="text-ink-muted">{item.class_name}</div>
                          </td>
                          <td className="py-3 pr-3">
                            <Badge variant={badge.variant} dot={badge.dot}>
                              {badge.label}
                            </Badge>
                            {item.is_banned && item.ban_reason && (
                              <p className="mt-1 max-w-[180px] text-[11px] leading-snug text-danger-fg">
                                {item.ban_reason}
                              </p>
                            )}
                          </td>
                          <td className="py-3 pr-3">
                            <span
                              className={cn(
                                "font-mono font-semibold tabular-nums",
                                item.ai_warnings > 0 ? "text-danger-fg" : "text-ink-secondary",
                              )}
                              title="Two-strike policy: the first detection is a warning, the second bans the participant from this competition."
                            >
                              {item.ai_warnings} / 2
                            </span>
                          </td>
                          <td className="py-3 font-mono tabular-nums text-ink">
                            {formatRemaining(item.remaining_seconds)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableContainer>
            )}

            <p className="type-body-sm">
              AI warning progress uses the two-strike policy: detection 1 of 2 is a warning and
              blocks the submission; detection 2 of 2 bans the participant from this competition.
            </p>
          </div>
        )}
      </Dialog>
    </div>
  );
}
