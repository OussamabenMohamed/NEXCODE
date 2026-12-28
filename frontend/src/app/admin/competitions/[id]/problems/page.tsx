"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Eye,
  EyeOff,
  ListChecks,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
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
import { ConfirmDialog, Dialog } from "@/components/dialog";
import { Input, Select, Textarea } from "@/components/form";
import {
  AdminBreadcrumbs,
  AdminCompetitionStatusBadges,
} from "@/components/admin-chrome";
import { adminCompetitionsApi, adminProblemsApi, ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAuth } from "@/lib/auth-context";
import type { CompetitionPublic } from "@/types/competition";
import type {
  Difficulty,
  ProblemAdmin,
  ProblemFields,
  ProblemLibraryItem,
} from "@/types/problem";

const MAX_SAMPLE_TESTS = 10;
const MAX_HIDDEN_TESTS = 100;
const MAX_EXAMPLE_CHARS = 10_000;
const MAX_EXPLANATION_CHARS = 2_000;
const MAX_HIDDEN_TEST_CHARS = 1_000_000;

const EMPTY: ProblemFields = {
  title: "",
  difficulty: "EASY",
  statement: "",
  input_format: "",
  output_format: "",
  constraints: "",
  sample_tests: [{ input: "", expected_output: "", explanation: "" }],
  hidden_tests: [{ input: "", expected_output: "" }],
  time_limit_ms: 2000,
  memory_limit_kb: 262144,
  max_points: 500,
  is_published: false,
};

const iconButton =
  "inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-30";

type ProblemErrorKey =
  | "title"
  | "statement"
  | "input_format"
  | "output_format"
  | "constraints"
  | "sample_tests"
  | "hidden_tests"
  | "time_limit_ms"
  | "memory_limit_kb"
  | "max_points";

type ProblemFormErrors = Partial<Record<ProblemErrorKey, string>>;

const FIELD_IDS: Array<[ProblemErrorKey, string]> = [
  ["title", "problem-title"],
  ["statement", "problem-statement"],
  ["input_format", "problem-input-format"],
  ["output_format", "problem-output-format"],
  ["constraints", "problem-constraints"],
  ["sample_tests", "problem-samples"],
  ["hidden_tests", "problem-hidden-tests"],
  ["time_limit_ms", "problem-time-limit"],
  ["memory_limit_kb", "problem-memory-limit"],
  ["max_points", "problem-max-points"],
];

const DIFFICULTY_TONE: Record<Difficulty, "success" | "warning" | "danger"> = {
  EASY: "success",
  MEDIUM: "warning",
  HARD: "danger",
};

function toFields(p: ProblemAdmin): ProblemFields {
  return {
    title: p.title,
    difficulty: p.difficulty,
    statement: p.statement,
    input_format: p.input_format,
    output_format: p.output_format,
    constraints: p.constraints,
    sample_tests: p.sample_tests,
    hidden_tests: p.hidden_tests,
    time_limit_ms: p.time_limit_ms,
    memory_limit_kb: p.memory_limit_kb,
    max_points: p.max_points,
    is_published: p.is_published,
  };
}

function parseNumericInput(raw: string): number {
  if (raw.trim() === "") return Number.NaN;
  return Number(raw);
}

function kbToMbValue(kb: number): string | number {
  if (!Number.isFinite(kb)) return "";
  const mb = kb / 1024;
  return Number.isInteger(mb) ? mb : Number(mb.toFixed(2));
}

function focusFirstInvalid(errors: ProblemFormErrors) {
  const first = FIELD_IDS.find(([key]) => Boolean(errors[key]));
  if (!first) return;
  window.requestAnimationFrame(() => {
    const el = document.getElementById(first[1]);
    el?.focus();
  });
}

function libraryDifficultyTone(difficulty: Difficulty): "success" | "warning" | "danger" {
  return DIFFICULTY_TONE[difficulty];
}

function validateProblemFields(form: ProblemFields): ProblemFormErrors {
  const errors: ProblemFormErrors = {};
  const title = form.title.trim();
  if (!title) {
    errors.title = "Title is required.";
  } else if (title.length < 2) {
    errors.title = "Title must be at least 2 characters.";
  } else if (title.length > 160) {
    errors.title = "Title must be 160 characters or fewer.";
  }

  const statement = form.statement.trim();
  if (!statement) {
    errors.statement = "Statement is required.";
  } else if (statement.length < 10) {
    errors.statement = "Statement must be at least 10 characters.";
  } else if (statement.length > 20_000) {
    errors.statement = "Statement must be 20,000 characters or fewer.";
  }

  for (const [key, label] of [
    ["input_format", "Input format"],
    ["output_format", "Output format"],
    ["constraints", "Constraints"],
  ] as const) {
    if (form[key].length > 5_000) {
      errors[key] = `${label} must be 5,000 characters or fewer.`;
    }
  }

  const examples = form.sample_tests.filter((t) => t.input || t.expected_output);
  if (form.sample_tests.length > MAX_SAMPLE_TESTS || examples.length > MAX_SAMPLE_TESTS) {
    errors.sample_tests = `At most ${MAX_SAMPLE_TESTS} examples are allowed.`;
  } else {
    const invalidIndex = form.sample_tests.findIndex((t) => {
      if (!t.input && !t.expected_output) return false;
      return (
        t.input.length > MAX_EXAMPLE_CHARS ||
        t.expected_output.length > MAX_EXAMPLE_CHARS ||
        (t.explanation ?? "").length > MAX_EXPLANATION_CHARS
      );
    });
    if (invalidIndex >= 0) {
      const t = form.sample_tests[invalidIndex];
      if (t.input.length > MAX_EXAMPLE_CHARS || t.expected_output.length > MAX_EXAMPLE_CHARS) {
        errors.sample_tests = `Example ${invalidIndex + 1}: input and expected output must be 10,000 characters or fewer.`;
      } else {
        errors.sample_tests = `Example ${invalidIndex + 1}: explanation must be 2,000 characters or fewer.`;
      }
    }
  }

  const hidden = form.hidden_tests.filter((t) => t.input || t.expected_output);
  if (form.hidden_tests.length > MAX_HIDDEN_TESTS || hidden.length > MAX_HIDDEN_TESTS) {
    errors.hidden_tests = `At most ${MAX_HIDDEN_TESTS} hidden tests are allowed.`;
  } else {
    const invalidIndex = form.hidden_tests.findIndex((t) => {
      if (!t.input && !t.expected_output) return false;
      return t.input.length > MAX_HIDDEN_TEST_CHARS || t.expected_output.length > MAX_HIDDEN_TEST_CHARS;
    });
    if (invalidIndex >= 0) {
      errors.hidden_tests = `Hidden test ${invalidIndex + 1}: input and expected output must be 1,000,000 characters or fewer.`;
    }
  }

  if (
    !Number.isInteger(form.time_limit_ms) ||
    form.time_limit_ms < 100 ||
    form.time_limit_ms > 10_000
  ) {
    errors.time_limit_ms = "Enter a whole number from 100 to 10,000 ms.";
  }

  if (
    !Number.isInteger(form.memory_limit_kb) ||
    form.memory_limit_kb < 16_384 ||
    form.memory_limit_kb > 1_048_576
  ) {
    errors.memory_limit_kb = "Enter a whole number from 16 to 1024 MB.";
  }

  if (!Number.isInteger(form.max_points) || form.max_points < 0 || form.max_points > 500) {
    errors.max_points = "Enter a whole number from 0 to 500.";
  }

  return errors;
}

export default function ProblemManagementPage() {
  const { id: competitionId } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, token, loading } = useAuth();
  const isStaff = user?.role === "ADMIN" || user?.role === "ORGANIZER";

  const [comp, setComp] = useState<CompetitionPublic | null>(null);
  const [problems, setProblems] = useState<ProblemAdmin[]>([]);
  const [selectedId, setSelectedId] = useState<string | "new" | null>(null);
  const [form, setForm] = useState<ProblemFields>(EMPTY);
  const [errors, setErrors] = useState<ProblemFormErrors>({});
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ProblemAdmin | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [showLibrary, setShowLibrary] = useState(false);
  const [libraryItems, setLibraryItems] = useState<ProblemLibraryItem[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryLoadError, setLibraryLoadError] = useState<string | null>(null);
  const [libraryAddingId, setLibraryAddingId] = useState<string | null>(null);
  const [libraryNotice, setLibraryNotice] = useState<string | null>(null);

  const loadSeq = useRef(0);
  const librarySeq = useRef(0);

  const locked = comp?.status === "LIVE" || comp?.status === "ENDED";

  const load = useCallback(async (silent = false) => {
    if (!token) return;
    const seq = ++loadSeq.current;
    if (silent) setRefreshing(true);
    setLoadError(null);
    try {
      const competitions = await adminCompetitionsApi.list(token);
      if (seq !== loadSeq.current) return;
      const competition = competitions.items.find((x) => x.id === competitionId) ?? null;
      setComp(competition);
      if (!competition) {
        setProblems([]);
        setLoaded(true);
        return;
      }
      const list = await adminProblemsApi.list(token, competitionId);
      if (seq !== loadSeq.current) return;
      setProblems(list.items);
      setLoaded(true);
    } catch (err) {
      if (seq !== loadSeq.current) return;
      setLoadError(err instanceof ApiError ? err.message : "Could not load problems.");
    } finally {
      if (seq === loadSeq.current) {
        setInitialLoading(false);
        setRefreshing(false);
      }
    }
  }, [token, competitionId]);

  useEffect(() => {
    if (!loading && (!user || !isStaff)) router.replace(user ? "/dashboard" : "/login");
  }, [loading, user, isStaff, router]);

  useEffect(() => {
    if (token && isStaff) void load();
  }, [token, isStaff, load]);

  useEffect(() => {
    if (locked && selectedId === "new") {
      setSelectedId(null);
      setErrors({});
    }
  }, [locked, selectedId]);

  const select = (p: ProblemAdmin | "new") => {
    if (busy) return;
    setNotice(null);
    setError(null);
    setErrors({});
    if (p === "new") {
      setSelectedId("new");
      setForm(EMPTY);
    } else {
      setSelectedId(p.id);
      setForm(toFields(p));
    }
  };

  const clearError = (key: ProblemErrorKey) => {
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const set = <K extends keyof ProblemFields>(key: K, value: ProblemFields[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || busy || !selectedId) return;
    setError(null);
    setNotice(null);
    const validation = validateProblemFields(form);
    setErrors(validation);
    if (Object.keys(validation).length > 0) {
      focusFirstInvalid(validation);
      return;
    }

    setBusy(true);
    try {
      const payload: ProblemFields = {
        ...form,
        title: form.title.trim(),
        statement: form.statement.trim(),
        sample_tests: form.sample_tests.filter((t) => t.input || t.expected_output),
        hidden_tests: form.hidden_tests.filter((t) => t.input || t.expected_output),
      };
      if (selectedId === "new") {
        const created = await adminProblemsApi.create(token, competitionId, payload);
        setProblems((prev) => [...prev, created]);
        setSelectedId(created.id);
        setForm(toFields(created));
        setNotice("Problem created.");
      } else {
        const changes: Partial<ProblemFields> = { ...payload };
        if (locked) delete changes.is_published;
        const updated = await adminProblemsApi.update(
          token,
          competitionId,
          selectedId,
          changes,
        );
        setProblems((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        setForm(toFields(updated));
        setNotice("Problem saved.");
      }
      setErrors({});
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const move = async (index: number, delta: number) => {
    if (!token || busy || locked) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const ids = problems.map((p) => p.id);
      const [moved] = ids.splice(index, 1);
      ids.splice(index + delta, 0, moved);
      const res = await adminProblemsApi.reorder(token, competitionId, ids);
      setProblems(res.items);
      setNotice("Problem order updated.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update the problem order.");
    } finally {
      setBusy(false);
    }
  };

  const openDelete = (target: ProblemAdmin) => {
    setDeleteError(null);
    setDeleteTarget(target);
  };

  const confirmRemove = async () => {
    if (!token || !deleteTarget || deleting) return;
    const target = deleteTarget;
    setDeleting(true);
    setDeleteError(null);
    setNotice(null);
    try {
      await adminProblemsApi.remove(token, competitionId, target.id);
      setProblems((prev) => prev.filter((p) => p.id !== target.id));
      if (selectedId === target.id) {
        setSelectedId(null);
        setErrors({});
      }
      setDeleteTarget(null);
      setError(null);
      setNotice(`Deleted "${target.title}".`);
    } catch (err) {
      setDeleteError(
        err instanceof ApiError ? err.message : "Could not delete the problem. Try again.",
      );
    } finally {
      setDeleting(false);
    }
  };

  const loadLibrary = async () => {
    if (!token) return;
    const seq = ++librarySeq.current;
    setLibraryLoading(true);
    setLibraryLoadError(null);
    try {
      const res = await adminProblemsApi.library(token, competitionId);
      if (seq !== librarySeq.current) return;
      setLibraryItems(res.items);
    } catch (err) {
      if (seq !== librarySeq.current) return;
      setLibraryLoadError(
        err instanceof ApiError ? err.message : "Could not load the problem library.",
      );
    } finally {
      if (seq === librarySeq.current) setLibraryLoading(false);
    }
  };

  const openLibrary = () => {
    if (locked || busy) return;
    setShowLibrary(true);
    setLibraryItems([]);
    setLibraryLoadError(null);
    setLibraryNotice(null);
    setError(null);
    void loadLibrary();
  };

  const closeLibrary = () => {
    if (libraryAddingId) return;
    librarySeq.current += 1;
    setLibraryLoading(false);
    setShowLibrary(false);
    setLibraryLoadError(null);
    setLibraryNotice(null);
  };

  const addFromLibrary = async (item: ProblemLibraryItem) => {
    if (!token || locked || libraryAddingId || item.already_added) return;
    setLibraryAddingId(item.id);
    setError(null);
    setLibraryNotice(null);
    setNotice(null);
    try {
      const created = await adminProblemsApi.addFromLibrary(token, competitionId, item.id);
      setProblems((prev) => [...prev, created]);
      setSelectedId(created.id);
      setForm(toFields(created));
      setErrors({});
      setLibraryItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, already_added: true } : x)),
      );
      const message = `"${item.title}" added to the competition.`;
      setNotice(message);
      setLibraryNotice(message);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not add the problem from the library.",
      );
    } finally {
      setLibraryAddingId(null);
    }
  };

  const selectedProblem = useMemo(
    () => (selectedId && selectedId !== "new" ? problems.find((p) => p.id === selectedId) ?? null : null),
    [problems, selectedId],
  );
  const selectedPosition = useMemo(
    () => (selectedProblem ? problems.findIndex((p) => p.id === selectedProblem.id) + 1 : null),
    [problems, selectedProblem],
  );

  if (loading || !user || !isStaff) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingState message={loading ? "Checking permissions..." : "Redirecting..."} />
      </div>
    );
  }

  const header = (
    <>
      <AdminBreadcrumbs
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Competitions", href: "/admin/competitions" },
          ...(comp
            ? [{ label: comp.title, href: `/admin/competitions/${comp.id}/problems` }]
            : []),
          { label: "Problems" },
        ]}
      />
      <PageHeader
        className="mb-6"
        eyebrow={
          comp ? (
            <AdminCompetitionStatusBadges competition={comp} />
          ) : undefined
        }
        title={`Problems${comp ? ` for ${comp.title}` : ""}`}
        description="Participants see published problems one at a time, top to bottom."
        actions={
          comp ? (
            <>
              <Link
                href={`/admin/competitions/${comp.id}/integrity`}
                className={buttonClasses({ variant: "secondary", size: "md" })}
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Integrity
              </Link>
              <Link
                href={`/admin/competitions/${comp.id}/results`}
                className={buttonClasses({ variant: "secondary", size: "md" })}
              >
                Results
              </Link>
              <Button
                type="button"
                variant="secondary"
                loading={refreshing}
                disabled={initialLoading || refreshing}
                onClick={() => void load(true)}
              >
                {!refreshing && <RefreshCw className="h-4 w-4" aria-hidden="true" />}
                Refresh
              </Button>
            </>
          ) : undefined
        }
      />
    </>
  );

  if (initialLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {header}
        <LoadingState message="Loading problems..." />
      </div>
    );
  }

  if (!loaded) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {header}
        <Alert variant="danger" title="Could not load problems">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{loadError ?? "The competition could not be loaded."}</span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={refreshing}
              onClick={() => void load(true)}
            >
              Retry
            </Button>
          </div>
        </Alert>
      </div>
    );
  }

  if (!comp) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {header}
        <Card>
          <EmptyState
            icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
            title="Competition not found"
            description="This competition may have been deleted, or the link is out of date."
            action={
              <Link
                href="/admin/competitions"
                className={buttonClasses({ variant: "secondary", size: "sm" })}
              >
                Back to competitions
              </Link>
            }
          />
        </Card>
      </div>
    );
  }

  const examplesAtLimit = form.sample_tests.length >= MAX_SAMPLE_TESTS;
  const hiddenAtLimit = form.hidden_tests.length >= MAX_HIDDEN_TESTS;
  const hasErrors = Object.keys(errors).length > 0;
  const saveLabel =
    selectedId === "new" ? "Create problem" : busy ? "Saving..." : "Save problem";

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {header}

      <Link
        href="/admin/competitions"
        className="mb-4 inline-flex items-center gap-1.5 rounded-sm text-xs font-semibold text-brand-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to competitions
      </Link>

      {locked && (
        <Alert variant="warning" className="mb-4">
          <span className="flex items-start gap-2">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              The competition is {comp.status.toLowerCase()}, so problems can&apos;t be added,
              removed, reordered or (un)published. You can still fix statements and tests; every
              change is recorded in the audit log.
            </span>
          </span>
        </Alert>
      )}

      {loadError && (
        <Alert variant="danger" className="mb-4" title="Could not refresh problems">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{loadError}</span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={refreshing}
              onClick={() => void load(true)}
            >
              Retry
            </Button>
          </div>
        </Alert>
      )}

      {error && (
        <Alert variant="danger" className="mb-4" title="Action failed">
          {error}
        </Alert>
      )}
      {notice && (
        <Alert variant="success" className="mb-4">
          {notice}
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Card padding="none" className="min-w-0">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div>
              <h2 className="type-card-title">Problem sequence</h2>
              <p className="mt-0.5 text-xs text-ink-muted" aria-live="polite">
                {problems.length} problem{problems.length === 1 ? "" : "s"}
                {locked ? " · order locked" : ""}
              </p>
            </div>
          </div>

          {problems.length === 0 ? (
            <EmptyState
              className="px-4 py-8"
              icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
              title="No problems yet"
              description={
                locked
                  ? "Problems can't be added while the competition is live or ended."
                  : "Add the first one participants will see."
              }
            />
          ) : (
            <ol className="divide-y divide-line">
              {problems.map((p, i) => {
                const active = selectedId === p.id;
                return (
                  <li key={p.id} className="min-w-0">
                    <div
                      className={cn(
                        "flex items-start gap-2 px-3 py-2.5 transition-colors",
                        active && "bg-brand-soft/60",
                      )}
                    >
                      <span className="mt-0.5 w-5 shrink-0 font-mono text-xs tabular-nums text-ink-muted">
                        {i + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => select(p)}
                        disabled={busy}
                        aria-current={active ? "true" : undefined}
                        className="min-w-0 flex-1 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-wait"
                      >
                        <span className="block break-words text-sm font-semibold text-ink">
                          {p.title}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                          <Badge variant={DIFFICULTY_TONE[p.difficulty]} className="px-2 py-0 text-[11px]">
                            {p.difficulty.toLowerCase()}
                          </Badge>
                          <span>
                            {p.hidden_tests.length} hidden{" "}
                            {p.hidden_tests.length === 1 ? "test" : "tests"}
                          </span>
                          <span className="inline-flex items-center gap-0.5">
                            {p.is_published ? (
                              <>
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                Published
                              </>
                            ) : (
                              <>
                                <EyeOff className="h-3 w-3" aria-hidden="true" />
                                Draft
                              </>
                            )}
                          </span>
                        </span>
                      </button>
                      <div className="flex shrink-0">
                        <button
                          type="button"
                          aria-label={`Move ${p.title} up`}
                          title="Move up"
                          disabled={locked || busy || i === 0}
                          onClick={() => void move(i, -1)}
                          className={iconButton}
                        >
                          <ArrowUp className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${p.title} down`}
                          title="Move down"
                          disabled={locked || busy || i === problems.length - 1}
                          onClick={() => void move(i, 1)}
                          className={iconButton}
                        >
                          <ArrowDown className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${p.title}`}
                          title="Delete problem"
                          disabled={locked || busy}
                          onClick={() => openDelete(p)}
                          className={`${iconButton} hover:bg-danger-soft hover:text-danger-fg`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          <div className="space-y-2 border-t border-line p-3">
            <Button
              type="button"
              variant="brandSoft"
              fullWidth
              disabled={locked || busy}
              onClick={openLibrary}
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" /> Problem library
            </Button>
            <Button
              type="button"
              fullWidth
              disabled={locked || busy}
              onClick={() => select("new")}
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Add problem manually
            </Button>
            {!locked && (
              <p className="text-center text-[11px] leading-relaxed text-ink-muted">
                Library problems are added as published at the end of the sequence.
              </p>
            )}
          </div>
        </Card>

        {selectedId ? (
          <Card padding="none" className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <h2 className="type-section-title break-words">
                  {selectedId === "new"
                    ? "New problem"
                    : selectedProblem
                      ? `Edit P${selectedPosition ?? ""}: ${selectedProblem.title}`
                      : "Edit problem"}
                </h2>
                <p className="mt-0.5 type-body-sm">
                  {selectedId === "new"
                    ? "Create a problem and choose whether participants can see it."
                    : "Changes are recorded in the audit log."}
                </p>
              </div>
              {selectedId !== "new" && selectedProblem && (
                <Badge variant={selectedProblem.is_published ? "brand" : "neutral"}>
                  {selectedProblem.is_published ? (
                    <Eye className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-3 w-3" aria-hidden="true" />
                  )}
                  {selectedProblem.is_published ? "Published" : "Draft"}
                </Badge>
              )}
            </div>

            <form onSubmit={(e) => void save(e)} noValidate className="space-y-6 p-5 sm:p-6">
              {hasErrors && (
                <Alert variant="danger" title="Check the highlighted fields">
                  Fix the errors below before saving the problem.
                </Alert>
              )}

              <section aria-labelledby="problem-overview-heading" className="space-y-4">
                <h3 id="problem-overview-heading" className="type-card-title">
                  Overview
                </h3>
                <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
                  <Input
                    id="problem-title"
                    label="Title"
                    required
                    minLength={2}
                    maxLength={160}
                    value={form.title}
                    error={errors.title}
                    onChange={(e) => {
                      set("title", e.target.value);
                      clearError("title");
                    }}
                    placeholder="Two Sum"
                  />
                  <Select
                    id="problem-difficulty"
                    label="Difficulty"
                    value={form.difficulty}
                    onChange={(e) => set("difficulty", e.target.value as Difficulty)}
                  >
                    <option value="EASY">Easy</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HARD">Hard</option>
                  </Select>
                </div>
              </section>

              <section aria-labelledby="problem-statement-heading" className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 id="problem-statement-heading" className="type-card-title">
                    Statement
                  </h3>
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                    {form.statement.length.toLocaleString()} / 20,000
                  </span>
                </div>
                <Textarea
                  id="problem-statement"
                  label="Problem statement"
                  required
                  minLength={10}
                  maxLength={20_000}
                  rows={7}
                  value={form.statement}
                  error={errors.statement}
                  placeholder="Describe the task participants need to solve."
                  onChange={(e) => {
                    set("statement", e.target.value);
                    clearError("statement");
                  }}
                />
                <div className="grid gap-4 md:grid-cols-3">
                  <Textarea
                    id="problem-input-format"
                    label="Input format"
                    maxLength={5_000}
                    rows={3}
                    value={form.input_format}
                    error={errors.input_format}
                    hint="Optional. Up to 5,000 characters."
                    onChange={(e) => {
                      set("input_format", e.target.value);
                      clearError("input_format");
                    }}
                  />
                  <Textarea
                    id="problem-output-format"
                    label="Output format"
                    maxLength={5_000}
                    rows={3}
                    value={form.output_format}
                    error={errors.output_format}
                    hint="Optional. Up to 5,000 characters."
                    onChange={(e) => {
                      set("output_format", e.target.value);
                      clearError("output_format");
                    }}
                  />
                  <Textarea
                    id="problem-constraints"
                    label="Constraints"
                    maxLength={5_000}
                    rows={3}
                    value={form.constraints}
                    error={errors.constraints}
                    hint="Optional. Up to 5,000 characters."
                    onChange={(e) => {
                      set("constraints", e.target.value);
                      clearError("constraints");
                    }}
                  />
                </div>
              </section>

              <fieldset
                id="problem-samples"
                tabIndex={-1}
                className="space-y-3 rounded-xl border border-brand-soft-border bg-brand-soft/20 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <legend className="sr-only">Examples shown to participants</legend>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="type-card-title">Examples</h3>
                      <Badge variant="brand">
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        Visible to participants
                      </Badge>
                    </div>
                    <p className="mt-1 type-body-sm">
                      Shown in the participant&apos;s problem statement.
                    </p>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-ink-muted">
                    {form.sample_tests.length} / {MAX_SAMPLE_TESTS}
                  </span>
                </div>

                {errors.sample_tests && (
                  <Alert variant="danger" role="alert" className="py-2">
                    {errors.sample_tests}
                  </Alert>
                )}

                {form.sample_tests.map((t, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-line bg-surface p-3"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        Example {i + 1}
                      </p>
                      <Button
                        type="button"
                        variant="dangerSoft"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          set(
                            "sample_tests",
                            form.sample_tests.filter((_, j) => j !== i),
                          );
                          clearError("sample_tests");
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove example
                      </Button>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <Textarea
                        id={`sample-${i}-input`}
                        label="Input"
                        placeholder="Example input"
                        rows={3}
                        maxLength={MAX_EXAMPLE_CHARS}
                        className="font-mono"
                        value={t.input}
                        onChange={(e) => {
                          set(
                            "sample_tests",
                            form.sample_tests.map((x, j) =>
                              j === i ? { ...x, input: e.target.value } : x,
                            ),
                          );
                          clearError("sample_tests");
                        }}
                      />
                      <Textarea
                        id={`sample-${i}-output`}
                        label="Expected output"
                        placeholder="Expected output"
                        rows={3}
                        maxLength={MAX_EXAMPLE_CHARS}
                        className="font-mono"
                        value={t.expected_output}
                        onChange={(e) => {
                          set(
                            "sample_tests",
                            form.sample_tests.map((x, j) =>
                              j === i ? { ...x, expected_output: e.target.value } : x,
                            ),
                          );
                          clearError("sample_tests");
                        }}
                      />
                      <Input
                        id={`sample-${i}-explanation`}
                        label="Explanation (optional)"
                        placeholder="Explain why the example works"
                        maxLength={MAX_EXPLANATION_CHARS}
                        containerClassName="md:col-span-2"
                        value={t.explanation ?? ""}
                        onChange={(e) => {
                          set(
                            "sample_tests",
                            form.sample_tests.map((x, j) =>
                              j === i ? { ...x, explanation: e.target.value } : x,
                            ),
                          );
                          clearError("sample_tests");
                        }}
                      />
                    </div>
                  </div>
                ))}

                <Button
                  type="button"
                  variant="brandSoft"
                  size="sm"
                  disabled={busy || examplesAtLimit}
                  title={examplesAtLimit ? `Maximum ${MAX_SAMPLE_TESTS} examples reached` : undefined}
                  onClick={() => {
                    set("sample_tests", [
                      ...form.sample_tests,
                      { input: "", expected_output: "", explanation: "" },
                    ]);
                    clearError("sample_tests");
                  }}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add example
                </Button>
                {examplesAtLimit && (
                  <p className="text-xs text-ink-muted">
                    You&apos;ve reached the maximum of {MAX_SAMPLE_TESTS} examples.
                  </p>
                )}
              </fieldset>

              <fieldset
                id="problem-hidden-tests"
                tabIndex={-1}
                className="space-y-3 rounded-xl border border-line bg-surface-muted/40 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <legend className="sr-only">Hidden tests used for judging only</legend>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="type-card-title">Hidden tests</h3>
                      <Badge variant="neutral">
                        <EyeOff className="h-3 w-3" aria-hidden="true" />
                        Judging only — never shown
                      </Badge>
                    </div>
                    <p className="mt-1 type-body-sm">
                      Used for judging only. Participants never see these, through the interface
                      or the API.
                    </p>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-ink-muted">
                    {form.hidden_tests.length} / {MAX_HIDDEN_TESTS}
                  </span>
                </div>

                {errors.hidden_tests && (
                  <Alert variant="danger" role="alert" className="py-2">
                    {errors.hidden_tests}
                  </Alert>
                )}

                {form.hidden_tests.map((t, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-line bg-surface p-3"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        Hidden test {i + 1}
                      </p>
                      <button
                        type="button"
                        aria-label={`Remove hidden test ${i + 1}`}
                        title="Remove hidden test"
                        disabled={busy}
                        onClick={() => {
                          set(
                            "hidden_tests",
                            form.hidden_tests.filter((_, j) => j !== i),
                          );
                          clearError("hidden_tests");
                        }}
                        className={`${iconButton} hover:bg-danger-soft hover:text-danger-fg`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <Textarea
                        id={`hidden-${i}-input`}
                        label="Input"
                        placeholder="Test input"
                        rows={2}
                        maxLength={MAX_HIDDEN_TEST_CHARS}
                        className="font-mono"
                        value={t.input}
                        onChange={(e) => {
                          set(
                            "hidden_tests",
                            form.hidden_tests.map((x, j) =>
                              j === i ? { ...x, input: e.target.value } : x,
                            ),
                          );
                          clearError("hidden_tests");
                        }}
                      />
                      <Textarea
                        id={`hidden-${i}-output`}
                        label="Expected output"
                        placeholder="Expected output"
                        rows={2}
                        maxLength={MAX_HIDDEN_TEST_CHARS}
                        className="font-mono"
                        value={t.expected_output}
                        onChange={(e) => {
                          set(
                            "hidden_tests",
                            form.hidden_tests.map((x, j) =>
                              j === i ? { ...x, expected_output: e.target.value } : x,
                            ),
                          );
                          clearError("hidden_tests");
                        }}
                      />
                    </div>
                  </div>
                ))}

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={busy || hiddenAtLimit}
                  title={hiddenAtLimit ? `Maximum ${MAX_HIDDEN_TESTS} hidden tests reached` : undefined}
                  onClick={() => {
                    set("hidden_tests", [
                      ...form.hidden_tests,
                      { input: "", expected_output: "" },
                    ]);
                    clearError("hidden_tests");
                  }}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add hidden test
                </Button>
                {hiddenAtLimit && (
                  <p className="text-xs text-ink-muted">
                    You&apos;ve reached the maximum of {MAX_HIDDEN_TESTS} hidden tests.
                  </p>
                )}
              </fieldset>

              <section aria-labelledby="problem-limits-heading" className="space-y-4">
                <h3 id="problem-limits-heading" className="type-card-title">
                  Limits &amp; scoring
                </h3>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Input
                    id="problem-time-limit"
                    type="number"
                    label="Time limit"
                    hint="100–10,000 ms"
                    min={100}
                    max={10_000}
                    step={1}
                    value={Number.isNaN(form.time_limit_ms) ? "" : form.time_limit_ms}
                    error={errors.time_limit_ms}
                    onChange={(e) => {
                      set("time_limit_ms", parseNumericInput(e.target.value));
                      clearError("time_limit_ms");
                    }}
                  />
                  <Input
                    id="problem-memory-limit"
                    type="number"
                    label="Memory limit"
                    hint="16–1024 MB"
                    min={16}
                    max={1024}
                    step={1}
                    value={kbToMbValue(form.memory_limit_kb)}
                    error={errors.memory_limit_kb}
                    onChange={(e) => {
                      const raw = e.target.value;
                      set("memory_limit_kb", raw.trim() === "" ? Number.NaN : Number(raw) * 1024);
                      clearError("memory_limit_kb");
                    }}
                  />
                  <Input
                    id="problem-max-points"
                    type="number"
                    label="Starting points"
                    hint="0–500; 500 is the default"
                    min={0}
                    max={500}
                    step={1}
                    value={Number.isNaN(form.max_points) ? "" : form.max_points}
                    error={errors.max_points}
                    onChange={(e) => {
                      set("max_points", parseNumericInput(e.target.value));
                      clearError("max_points");
                    }}
                  />
                </div>
              </section>

              <div className="space-y-2 border-t border-line pt-4">
                <label className="flex items-start gap-2.5 text-sm text-ink-secondary">
                  <input
                    type="checkbox"
                    disabled={locked || busy}
                    checked={form.is_published}
                    onChange={(e) => set("is_published", e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-line-strong accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-60"
                  />
                  <span>
                    <span className="font-medium text-ink">
                      Published (included in the participant sequence)
                    </span>
                    <span className="mt-0.5 block type-body-sm">
                      {locked
                        ? "Publication can't be changed while the competition is live or ended."
                        : form.is_published
                          ? "Participants will see this problem in sequence."
                          : "Saved as a draft; participants will not see it yet."}
                    </span>
                  </span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
                <Button type="submit" loading={busy} disabled={busy}>
                  {saveLabel}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    setSelectedId(null);
                    setErrors({});
                  }}
                >
                  Close
                </Button>
                {hasErrors && (
                  <span className="text-xs text-ink-muted" role="status">
                    Fix the highlighted fields to continue.
                  </span>
                )}
              </div>
            </form>
          </Card>
        ) : (
          <div className="flex min-h-64 items-center justify-center rounded-2xl border border-dashed border-line p-10">
            <EmptyState
              icon={<ListChecks className="h-5 w-5" aria-hidden="true" />}
              title="Select a problem"
              description={
                locked
                  ? "Select a problem to edit its statement and tests."
                  : "Select a problem to edit it, or add a new one."
              }
            />
          </div>
        )}
      </div>

      <Dialog
        open={showLibrary}
        onClose={closeLibrary}
        title="Problem library"
        description="Ready-to-use classic LeetCode-style challenges, adapted to stdin/stdout with sample and hidden tests. Problems are added as published and appear at the end of the sequence."
        size="lg"
        dismissible={libraryAddingId === null}
        footer={
          <Button
            type="button"
            variant="secondary"
            disabled={libraryAddingId !== null}
            onClick={closeLibrary}
          >
            Close
          </Button>
        }
      >
        <div className="space-y-3">
          {libraryNotice && <Alert variant="success">{libraryNotice}</Alert>}
          {error && (
            <Alert variant="danger" title="Could not add problem">
              {error}
            </Alert>
          )}
          {libraryLoadError && (
            <Alert variant="danger" title="Could not load the problem library">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>{libraryLoadError}</span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={libraryLoading}
                  onClick={() => void loadLibrary()}
                >
                  Retry
                </Button>
              </div>
            </Alert>
          )}

          {libraryLoading ? (
            <div role="status" aria-label="Loading problem library" className="space-y-2 py-1">
              {Array.from({ length: 4 }).map((_, index) => (
                <div
                  key={index}
                  aria-hidden="true"
                  className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-3"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-64 max-w-full" />
                  </div>
                  <Skeleton className="h-7 w-28" />
                </div>
              ))}
              <span className="sr-only">Loading problem library...</span>
            </div>
          ) : libraryLoadError ? null : libraryItems.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
              title="No library problems available"
              description="The problem library is empty right now."
            />
          ) : (
            <ul className="divide-y divide-line">
              {libraryItems.map((item) => {
                const adding = libraryAddingId === item.id;
                return (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0 max-w-xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink">{item.title}</span>
                        <Badge variant={libraryDifficultyTone(item.difficulty)}>
                          {item.difficulty.toLowerCase()}
                        </Badge>
                        <span className="text-xs text-ink-muted">{item.topic}</span>
                      </div>
                      <p className="mt-1 type-body-sm">{item.summary}</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      loading={adding}
                      disabled={libraryAddingId !== null || item.already_added}
                      onClick={() => void addFromLibrary(item)}
                    >
                      {item.already_added ? "Added" : adding ? "Adding..." : "Add to competition"}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          if (deleting) return;
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={() => void confirmRemove()}
        title={
          deleteTarget
            ? `Delete "${deleteTarget.title}"?`
            : "Delete problem"
        }
        description="This removes the problem and its examples and hidden tests. This can't be undone."
        confirmLabel={deleting ? "Deleting..." : "Delete problem"}
        loading={deleting}
      >
        <div className="space-y-3">
          <Alert variant="warning">This action cannot be undone.</Alert>
          {deleteError && (
            <Alert variant="danger" title="Could not delete problem">
              {deleteError}
            </Alert>
          )}
        </div>
      </ConfirmDialog>
    </div>
  );
}
