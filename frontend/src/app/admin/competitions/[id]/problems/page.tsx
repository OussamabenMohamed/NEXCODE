"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  EyeOff,
  Lock,
  Plus,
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
} from "@/components/ui";
import { ConfirmDialog, Dialog } from "@/components/dialog";
import { Input, Select, Textarea } from "@/components/form";
import { adminCompetitionsApi, adminProblemsApi, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { CompetitionPublic } from "@/types/competition";
import type { Difficulty, ProblemAdmin, ProblemFields, ProblemLibraryItem } from "@/types/problem";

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

export default function ProblemManagementPage() {
  const { id: competitionId } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, token, loading } = useAuth();
  const isStaff = user?.role === "ADMIN" || user?.role === "ORGANIZER";

  const [comp, setComp] = useState<CompetitionPublic | null>(null);
  const [problems, setProblems] = useState<ProblemAdmin[]>([]);
  const [selectedId, setSelectedId] = useState<string | "new" | null>(null);
  const [form, setForm] = useState<ProblemFields>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProblemAdmin | null>(null);
  const [showLibrary, setShowLibrary] = useState(false);
  const [libraryItems, setLibraryItems] = useState<ProblemLibraryItem[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);

  const locked = comp?.status === "LIVE" || comp?.status === "ENDED";

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [c, list] = await Promise.all([
        adminCompetitionsApi
          .list(token)
          .then((r) => r.items.find((x) => x.id === competitionId) ?? null),
        adminProblemsApi.list(token, competitionId),
      ]);
      setComp(c);
      setProblems(list.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load problems.");
    }
  }, [token, competitionId]);

  useEffect(() => {
    if (!loading && (!user || !isStaff)) router.replace(user ? "/dashboard" : "/login");
  }, [loading, user, isStaff, router]);

  useEffect(() => {
    if (token && isStaff) void load();
  }, [token, isStaff, load]);

  const select = (p: ProblemAdmin | "new") => {
    setNotice(null);
    setError(null);
    if (p === "new") {
      setSelectedId("new");
      setForm(EMPTY);
    } else {
      setSelectedId(p.id);
      setForm(toFields(p));
    }
  };

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(done);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      if (!token) return;
      const payload: ProblemFields = {
        ...form,
        sample_tests: form.sample_tests.filter((t) => t.input || t.expected_output),
        hidden_tests: form.hidden_tests.filter((t) => t.input || t.expected_output),
      };
      if (selectedId === "new") {
        const created = await adminProblemsApi.create(token, competitionId, payload);
        setSelectedId(created.id);
      } else if (selectedId) {
        const changes: Partial<ProblemFields> = { ...payload };
        if (locked) delete changes.is_published;
        await adminProblemsApi.update(token, competitionId, selectedId, changes);
      }
      await load();
    }, selectedId === "new" ? "Problem created." : "Problem saved.");

  const move = (index: number, delta: number) =>
    run(async () => {
      if (!token) return;
      const ids = problems.map((p) => p.id);
      const [moved] = ids.splice(index, 1);
      ids.splice(index + delta, 0, moved);
      const res = await adminProblemsApi.reorder(token, competitionId, ids);
      setProblems(res.items);
    }, "Order updated.");

  const confirmRemove = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    await run(async () => {
      if (!token) return;
      await adminProblemsApi.remove(token, competitionId, target.id);
      if (selectedId === target.id) setSelectedId(null);
      await load();
    }, "Problem deleted.");
  };

  const loadLibrary = async () => {
    if (!token) return;
    setLibraryLoading(true);
    setError(null);
    try {
      const res = await adminProblemsApi.library(token, competitionId);
      setLibraryItems(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load the problem library.");
    } finally {
      setLibraryLoading(false);
    }
  };

  const openLibrary = () => {
    setShowLibrary(true);
    void loadLibrary();
  };

  const addFromLibrary = (item: ProblemLibraryItem) =>
    run(async () => {
      if (!token) return;
      const created = await adminProblemsApi.addFromLibrary(token, competitionId, item.id);
      setSelectedId(created.id);
      setForm(toFields(created));
      setLibraryItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, already_added: true } : x)),
      );
      await load();
    }, `"${item.title}" added to the competition.`);

  const set = <K extends keyof ProblemFields>(key: K, value: ProblemFields[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  if (loading || !user || !isStaff) return null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        href="/admin/competitions"
        className="mb-4 inline-flex items-center gap-1.5 rounded-sm text-xs font-semibold text-brand-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to competitions
      </Link>
      <PageHeader
        className="mb-6"
        eyebrow={comp && <Badge variant={locked ? "warning" : "neutral"}>{comp.status}</Badge>}
        title={`Problems${comp ? ` for ${comp.title}` : ""}`}
        description="Participants see published problems one at a time, top to bottom."
      />

      {locked && (
        <Alert variant="warning" className="mb-4">
          <span className="flex items-start gap-2">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              The competition is {comp?.status.toLowerCase()}, so problems can&apos;t be added,
              removed, reordered or (un)published. You can still fix statements and tests; every
              change is recorded in the audit log.
            </span>
          </span>
        </Alert>
      )}
      {error && (
        <Alert variant="danger" className="mb-4">
          {error}
        </Alert>
      )}
      {notice && (
        <Alert variant="success" className="mb-4">
          {notice}
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div>
          <ol className="space-y-2">
            {problems.map((p, i) => (
              <li key={p.id}>
                <div
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                    selectedId === p.id
                      ? "border-brand-soft-border bg-brand-soft"
                      : "border-line bg-surface"
                  }`}
                >
                  <span className="w-5 font-mono text-sm tabular-nums text-ink-muted">
                    {i + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => select(p)}
                    aria-current={selectedId === p.id ? "true" : undefined}
                    className="min-w-0 flex-1 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                  >
                    <span className="block truncate text-sm font-semibold text-ink">
                      {p.title}
                    </span>
                    <span className="flex items-center gap-1.5 text-xs text-ink-muted">
                      {p.difficulty.toLowerCase()}, {p.hidden_tests.length} hidden{" "}
                      {p.hidden_tests.length === 1 ? "test" : "tests"}
                      {!p.is_published && (
                        <>
                          <EyeOff className="h-3 w-3" aria-hidden="true" /> draft
                        </>
                      )}
                    </span>
                  </button>
                  <div className="flex shrink-0">
                    <button
                      type="button"
                      aria-label={`Move ${p.title} up`}
                      disabled={locked || busy || i === 0}
                      onClick={() => move(i, -1)}
                      className={iconButton}
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${p.title} down`}
                      disabled={locked || busy || i === problems.length - 1}
                      onClick={() => move(i, 1)}
                      className={iconButton}
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${p.title}`}
                      disabled={locked || busy}
                      onClick={() => setDeleteTarget(p)}
                      className={`${iconButton} hover:bg-danger-soft hover:text-danger-fg`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          {problems.length === 0 && (
            <div className="rounded-xl border border-dashed border-line px-4 py-6">
              <EmptyState
                title="No problems yet"
                description="Add the first one participants will see."
              />
            </div>
          )}
          <div className="mt-3 space-y-2">
            <Button
              type="button"
              variant="brandSoft"
              fullWidth
              disabled={locked}
              onClick={openLibrary}
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" /> Problem library
            </Button>
            <Button
              type="button"
              fullWidth
              disabled={locked}
              onClick={() => select("new")}
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Add problem manually
            </Button>
          </div>
        </div>

        {selectedId ? (
          <Card>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
              className="space-y-5"
            >
              <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
                <Input
                  label="Title"
                  required
                  minLength={2}
                  value={form.title}
                  onChange={(e) => set("title", e.target.value)}
                />
                <Select
                  label="Difficulty"
                  value={form.difficulty}
                  onChange={(e) => set("difficulty", e.target.value as Difficulty)}
                >
                  <option value="EASY">Easy</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HARD">Hard</option>
                </Select>
              </div>
              <Textarea
                label="Statement"
                required
                minLength={10}
                rows={7}
                value={form.statement}
                onChange={(e) => set("statement", e.target.value)}
              />
              <div className="grid gap-4 md:grid-cols-3">
                <Textarea
                  label="Input format"
                  rows={3}
                  value={form.input_format}
                  onChange={(e) => set("input_format", e.target.value)}
                />
                <Textarea
                  label="Output format"
                  rows={3}
                  value={form.output_format}
                  onChange={(e) => set("output_format", e.target.value)}
                />
                <Textarea
                  label="Constraints"
                  rows={3}
                  value={form.constraints}
                  onChange={(e) => set("constraints", e.target.value)}
                />
              </div>

              <fieldset>
                <legend className="type-card-title">Examples</legend>
                <p className="type-body-sm">Shown to participants.</p>
                {form.sample_tests.map((t, i) => (
                  <div
                    key={i}
                    className="mt-3 grid gap-2 rounded-xl border border-line p-3 md:grid-cols-2"
                  >
                    <Textarea
                      aria-label={`Example ${i + 1} input`}
                      placeholder="Input"
                      rows={3}
                      className="font-mono"
                      value={t.input}
                      onChange={(e) =>
                        set(
                          "sample_tests",
                          form.sample_tests.map((x, j) =>
                            j === i ? { ...x, input: e.target.value } : x,
                          ),
                        )
                      }
                    />
                    <Textarea
                      aria-label={`Example ${i + 1} output`}
                      placeholder="Expected output"
                      rows={3}
                      className="font-mono"
                      value={t.expected_output}
                      onChange={(e) =>
                        set(
                          "sample_tests",
                          form.sample_tests.map((x, j) =>
                            j === i ? { ...x, expected_output: e.target.value } : x,
                          ),
                        )
                      }
                    />
                    <Input
                      aria-label={`Example ${i + 1} explanation`}
                      placeholder="Explanation (optional)"
                      containerClassName="md:col-span-2"
                      value={t.explanation ?? ""}
                      onChange={(e) =>
                        set(
                          "sample_tests",
                          form.sample_tests.map((x, j) =>
                            j === i ? { ...x, explanation: e.target.value } : x,
                          ),
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="dangerSoft"
                      size="sm"
                      className="justify-self-start"
                      onClick={() =>
                        set(
                          "sample_tests",
                          form.sample_tests.filter((_, j) => j !== i),
                        )
                      }
                    >
                      Remove example
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="brandSoft"
                  size="sm"
                  className="mt-2"
                  onClick={() =>
                    set("sample_tests", [
                      ...form.sample_tests,
                      { input: "", expected_output: "", explanation: "" },
                    ])
                  }
                >
                  Add example
                </Button>
              </fieldset>

              <fieldset>
                <legend className="type-card-title">Hidden tests</legend>
                <p className="type-body-sm">
                  Used for judging only. Participants never see these, through the interface or the
                  API.
                </p>
                {form.hidden_tests.map((t, i) => (
                  <div
                    key={i}
                    className="mt-3 grid gap-2 rounded-xl border border-line p-3 md:grid-cols-[1fr_1fr_auto]"
                  >
                    <Textarea
                      aria-label={`Hidden test ${i + 1} input`}
                      placeholder="Input"
                      rows={2}
                      className="font-mono"
                      value={t.input}
                      onChange={(e) =>
                        set(
                          "hidden_tests",
                          form.hidden_tests.map((x, j) =>
                            j === i ? { ...x, input: e.target.value } : x,
                          ),
                        )
                      }
                    />
                    <Textarea
                      aria-label={`Hidden test ${i + 1} output`}
                      placeholder="Expected output"
                      rows={2}
                      className="font-mono"
                      value={t.expected_output}
                      onChange={(e) =>
                        set(
                          "hidden_tests",
                          form.hidden_tests.map((x, j) =>
                            j === i ? { ...x, expected_output: e.target.value } : x,
                          ),
                        )
                      }
                    />
                    <button
                      type="button"
                      aria-label={`Remove hidden test ${i + 1}`}
                      onClick={() =>
                        set(
                          "hidden_tests",
                          form.hidden_tests.filter((_, j) => j !== i),
                        )
                      }
                      className={`${iconButton} self-start hover:bg-danger-soft hover:text-danger-fg`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="brandSoft"
                  size="sm"
                  className="mt-2"
                  onClick={() =>
                    set("hidden_tests", [...form.hidden_tests, { input: "", expected_output: "" }])
                  }
                >
                  Add hidden test
                </Button>
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-3">
                <Input
                  type="number"
                  label="Time limit"
                  hint="ms"
                  min={100}
                  max={10000}
                  value={form.time_limit_ms}
                  onChange={(e) => set("time_limit_ms", Number(e.target.value))}
                />
                <Input
                  type="number"
                  label="Memory limit"
                  hint="MB"
                  min={16}
                  max={1024}
                  value={Math.round(form.memory_limit_kb / 1024)}
                  onChange={(e) => set("memory_limit_kb", Number(e.target.value) * 1024)}
                />
                <Input
                  type="number"
                  label="Starting points"
                  hint="max 500"
                  min={0}
                  max={500}
                  step={100}
                  value={form.max_points}
                  onChange={(e) => set("max_points", Number(e.target.value))}
                />
              </div>

              <label className="flex items-center gap-2 text-sm text-ink-secondary">
                <input
                  type="checkbox"
                  disabled={locked}
                  checked={form.is_published}
                  onChange={(e) => set("is_published", e.target.checked)}
                  className="h-4 w-4 rounded border-line-strong accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                />
                Published (included in the participant sequence)
              </label>

              <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                <Button type="submit" loading={busy}>
                  {busy ? "Saving…" : selectedId === "new" ? "Create problem" : "Save problem"}
                </Button>
                <Button type="button" variant="secondary" onClick={() => setSelectedId(null)}>
                  Close
                </Button>
              </div>
            </form>
          </Card>
        ) : (
          <div className="flex items-center justify-center rounded-2xl border border-dashed border-line p-10">
            <EmptyState
              title="Select a problem"
              description="Select a problem to edit it, or add a new one."
            />
          </div>
        )}
      </div>

      <Dialog
        open={showLibrary}
        onClose={() => setShowLibrary(false)}
        title="Problem library"
        description="Ready-to-use classic LeetCode-style challenges, adapted to stdin/stdout with sample and hidden tests. Problems are added as published and appear at the end of the sequence."
        size="lg"
        footer={
          <Button type="button" variant="secondary" onClick={() => setShowLibrary(false)}>
            Close
          </Button>
        }
      >
        {libraryLoading ? (
          <LoadingState card={false} message="Loading library..." className="py-6" />
        ) : libraryItems.length === 0 ? (
          <EmptyState title="The library is empty right now" />
        ) : (
          <ul className="divide-y divide-line">
            {libraryItems.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 max-w-xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{item.title}</span>
                    <Badge
                      variant={
                        item.difficulty === "EASY"
                          ? "success"
                          : item.difficulty === "MEDIUM"
                            ? "warning"
                            : "danger"
                      }
                    >
                      {item.difficulty}
                    </Badge>
                    <span className="text-xs text-ink-muted">{item.topic}</span>
                  </div>
                  <p className="mt-1 type-body-sm">{item.summary}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || locked || item.already_added}
                  onClick={() => void addFromLibrary(item)}
                >
                  {item.already_added ? "Added" : busy ? "Adding..." : "Add to competition"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => !busy && setDeleteTarget(null)}
        onConfirm={() => void confirmRemove()}
        title={deleteTarget ? `Delete "${deleteTarget.title}"?` : "Delete problem"}
        description="This can't be undone."
        confirmLabel="Delete problem"
        loading={busy}
      />
    </div>
  );
}
