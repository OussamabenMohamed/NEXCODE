"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, BookOpen, EyeOff, Lock, Plus, Trash2, X } from "lucide-react";
import { Badge, Card } from "@/components/ui";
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

const input =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-white";
const mono = `${input} font-mono`;

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-800 dark:text-slate-200">{label}</span>
      {hint && <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">{hint}</span>}
      <div className="mt-1">{children}</div>
    </label>
  );
}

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
  const [showLibrary, setShowLibrary] = useState(false);
  const [libraryItems, setLibraryItems] = useState<ProblemLibraryItem[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);

  const locked = comp?.status === "LIVE" || comp?.status === "ENDED";

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [c, list] = await Promise.all([
        adminCompetitionsApi.list(token).then((r) => r.items.find((x) => x.id === competitionId) ?? null),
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

  const remove = (p: ProblemAdmin) => {
    if (!window.confirm(`Delete "${p.title}"? This can't be undone.`)) return;
    void run(async () => {
      if (!token) return;
      await adminProblemsApi.remove(token, competitionId, p.id);
      if (selectedId === p.id) setSelectedId(null);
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
      <Link href="/admin/competitions" className="text-sm font-medium text-indigo-600 dark:text-indigo-400">
        Back to competitions
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Problems{comp ? ` for ${comp.title}` : ""}
        </h1>
        {comp && <Badge variant={locked ? "warning" : "neutral"}>{comp.status}</Badge>}
      </div>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
        Participants see published problems one at a time, top to bottom.
      </p>

      {locked && (
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          The competition is {comp?.status.toLowerCase()}, so problems can&apos;t be added, removed, reordered or
          (un)published. You can still fix statements and tests; every change is recorded in the audit log.
        </p>
      )}
      {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">{notice}</p>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div>
          <ol className="space-y-2">
            {problems.map((p, i) => (
              <li key={p.id}>
                <div
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 ${
                    selectedId === p.id
                      ? "border-indigo-400 bg-indigo-50 dark:border-indigo-700 dark:bg-indigo-950/50"
                      : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                  }`}
                >
                  <span className="w-5 font-mono text-sm tabular-nums text-slate-500">{i + 1}</span>
                  <button type="button" onClick={() => select(p)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{p.title}</span>
                    <span className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      {p.difficulty.toLowerCase()}, {p.hidden_tests.length} hidden {p.hidden_tests.length === 1 ? "test" : "tests"}
                      {!p.is_published && (
                        <>
                          <EyeOff className="h-3 w-3" aria-hidden /> draft
                        </>
                      )}
                    </span>
                  </button>
                  <div className="flex">
                    <button type="button" aria-label="Move up" disabled={locked || busy || i === 0} onClick={() => move(i, -1)} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800">
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label="Move down" disabled={locked || busy || i === problems.length - 1} onClick={() => move(i, 1)} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800">
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label={`Delete ${p.title}`} disabled={locked || busy} onClick={() => remove(p)} className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 dark:hover:bg-rose-950">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          {problems.length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500 dark:border-slate-700">
              No problems yet. Add the first one participants will see.
            </p>
          )}
          <div className="mt-3 space-y-2">
            <button
              type="button"
              disabled={locked}
              onClick={openLibrary}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-950"
            >
              <BookOpen className="h-4 w-4" aria-hidden /> Problem library
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => select("new")}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden /> Add problem manually
            </button>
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
                <Field label="Title">
                  <input required minLength={2} className={input} value={form.title} onChange={(e) => set("title", e.target.value)} />
                </Field>
                <Field label="Difficulty">
                  <select className={input} value={form.difficulty} onChange={(e) => set("difficulty", e.target.value as Difficulty)}>
                    <option value="EASY">Easy</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HARD">Hard</option>
                  </select>
                </Field>
              </div>
              <Field label="Statement">
                <textarea required minLength={10} rows={7} className={input} value={form.statement} onChange={(e) => set("statement", e.target.value)} />
              </Field>
              <div className="grid gap-4 md:grid-cols-3">
                <Field label="Input format">
                  <textarea rows={3} className={input} value={form.input_format} onChange={(e) => set("input_format", e.target.value)} />
                </Field>
                <Field label="Output format">
                  <textarea rows={3} className={input} value={form.output_format} onChange={(e) => set("output_format", e.target.value)} />
                </Field>
                <Field label="Constraints">
                  <textarea rows={3} className={input} value={form.constraints} onChange={(e) => set("constraints", e.target.value)} />
                </Field>
              </div>

              <fieldset>
                <legend className="text-sm font-semibold text-slate-900 dark:text-white">Examples</legend>
                <p className="text-xs text-slate-500 dark:text-slate-400">Shown to participants.</p>
                {form.sample_tests.map((t, i) => (
                  <div key={i} className="mt-3 grid gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800 md:grid-cols-2">
                    <textarea aria-label={`Example ${i + 1} input`} placeholder="Input" rows={3} className={mono} value={t.input}
                      onChange={(e) => set("sample_tests", form.sample_tests.map((x, j) => (j === i ? { ...x, input: e.target.value } : x)))} />
                    <textarea aria-label={`Example ${i + 1} output`} placeholder="Expected output" rows={3} className={mono} value={t.expected_output}
                      onChange={(e) => set("sample_tests", form.sample_tests.map((x, j) => (j === i ? { ...x, expected_output: e.target.value } : x)))} />
                    <input aria-label={`Example ${i + 1} explanation`} placeholder="Explanation (optional)" className={`${input} md:col-span-2`} value={t.explanation ?? ""}
                      onChange={(e) => set("sample_tests", form.sample_tests.map((x, j) => (j === i ? { ...x, explanation: e.target.value } : x)))} />
                    <button type="button" onClick={() => set("sample_tests", form.sample_tests.filter((_, j) => j !== i))} className="justify-self-start text-xs font-medium text-rose-600 dark:text-rose-400">
                      Remove example
                    </button>
                  </div>
                ))}
                <button type="button" onClick={() => set("sample_tests", [...form.sample_tests, { input: "", expected_output: "", explanation: "" }])} className="mt-2 text-sm font-medium text-indigo-600 dark:text-indigo-400">
                  Add example
                </button>
              </fieldset>

              <fieldset>
                <legend className="text-sm font-semibold text-slate-900 dark:text-white">Hidden tests</legend>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Used for judging only. Participants never see these, through the interface or the API.
                </p>
                {form.hidden_tests.map((t, i) => (
                  <div key={i} className="mt-3 grid gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800 md:grid-cols-[1fr_1fr_auto]">
                    <textarea aria-label={`Hidden test ${i + 1} input`} placeholder="Input" rows={2} className={mono} value={t.input}
                      onChange={(e) => set("hidden_tests", form.hidden_tests.map((x, j) => (j === i ? { ...x, input: e.target.value } : x)))} />
                    <textarea aria-label={`Hidden test ${i + 1} output`} placeholder="Expected output" rows={2} className={mono} value={t.expected_output}
                      onChange={(e) => set("hidden_tests", form.hidden_tests.map((x, j) => (j === i ? { ...x, expected_output: e.target.value } : x)))} />
                    <button type="button" aria-label={`Remove hidden test ${i + 1}`} onClick={() => set("hidden_tests", form.hidden_tests.filter((_, j) => j !== i))} className="self-start rounded p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                <button type="button" onClick={() => set("hidden_tests", [...form.hidden_tests, { input: "", expected_output: "" }])} className="mt-2 text-sm font-medium text-indigo-600 dark:text-indigo-400">
                  Add hidden test
                </button>
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Time limit" hint="ms">
                  <input type="number" min={100} max={10000} className={input} value={form.time_limit_ms} onChange={(e) => set("time_limit_ms", Number(e.target.value))} />
                </Field>
                <Field label="Memory limit" hint="MB">
                  <input type="number" min={16} max={1024} className={input} value={Math.round(form.memory_limit_kb / 1024)} onChange={(e) => set("memory_limit_kb", Number(e.target.value) * 1024)} />
                </Field>
                <Field label="Starting points" hint="max 500">
                  <input type="number" min={0} max={500} step={100} className={input} value={form.max_points} onChange={(e) => set("max_points", Number(e.target.value))} />
                </Field>
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200">
                <input type="checkbox" disabled={locked} checked={form.is_published} onChange={(e) => set("is_published", e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
                Published (included in the participant sequence)
              </label>

              <div className="flex gap-2">
                <button type="submit" disabled={busy} className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60">
                  {busy ? "Saving…" : selectedId === "new" ? "Create problem" : "Save problem"}
                </button>
                <button type="button" onClick={() => setSelectedId(null)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                  Close
                </button>
              </div>
            </form>
          </Card>
        ) : (
          <div className="flex items-center justify-center rounded-2xl border border-dashed border-slate-300 p-10 text-sm text-slate-500 dark:border-slate-700">
            Select a problem to edit it, or add a new one.
          </div>
        )}
      </div>

      {showLibrary && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Problem library"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowLibrary(false);
          }}
        >
          <div className="my-8 w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Problem library
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Ready-to-use classic LeetCode-style challenges, adapted to stdin/stdout with
                  sample and hidden tests. Problems are added as published and appear at the end of
                  the sequence.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLibrary(false)}
                aria-label="Close problem library"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {libraryLoading ? (
              <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">Loading library...</p>
            ) : libraryItems.length === 0 ? (
              <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">
                The library is empty right now.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {libraryItems.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0 max-w-xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {item.title}
                        </span>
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
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {item.topic}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        {item.summary}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy || locked || item.already_added}
                      onClick={() => void addFromLibrary(item)}
                      className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {item.already_added ? "Added" : busy ? "Adding..." : "Add to competition"}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
