"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2, Clock, Eraser, History, Lock, Maximize, Send, ShieldCheck, Trophy } from "lucide-react";
import type { OnMount } from "@monaco-editor/react";
import { Badge, Card } from "@/components/ui";
import { CodeEditor } from "@/components/code-editor";
import { PointsMeter } from "@/components/points-meter";
import { VerdictPanel } from "@/components/verdict";
import { ApiError, competitionsApi, submissionsApi, workspaceApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useIntegrityMonitor } from "@/hooks/use-integrity-monitor";
import { findHiddenCharacters, type HiddenCharacter, removeHiddenCharacters } from "@/lib/hidden-characters";
import { LANGUAGES, LANGUAGE_BY_ID, type LanguageId } from "@/lib/languages";
import type { CompetitionPublic } from "@/types/competition";
import type { TimelineItem, WorkspaceResponse } from "@/types/problem";
import { IN_FLIGHT, type SubmissionPublic } from "@/types/submission";

const RESYNC_MS = 30_000;

function formatHms(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function readDraft(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeDraft(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode / quota): drafts simply aren't kept */
  }
}

const DIFFICULTY_BADGE = { EASY: "success", MEDIUM: "warning", HARD: "danger" } as const;

function Timeline({ items, current }: { items: TimelineItem[]; current?: number }) {
  return (
    <ol className="flex items-center gap-1.5" aria-label="Problem progress">
      {items.map((t) => {
        const isCurrent = t.position === current && t.status === "UNLOCKED";
        const label =
          t.status === "SOLVED"
            ? `Problem ${t.position + 1}: solved, ${t.awarded_points} points`
            : t.status === "EXPIRED"
              ? `Problem ${t.position + 1}: time ran out`
              : isCurrent
                ? `Problem ${t.position + 1}: current`
                : `Problem ${t.position + 1}: locked`;
        return (
          <li
            key={t.position}
            title={label}
            aria-label={label}
            aria-current={isCurrent ? "step" : undefined}
            className={`flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 font-mono text-xs font-semibold tabular-nums ${
              t.status === "SOLVED"
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                : t.status === "EXPIRED"
                  ? "bg-slate-100 text-slate-400 line-through dark:bg-slate-800 dark:text-slate-500"
                  : isCurrent
                    ? "bg-indigo-600 text-white ring-2 ring-indigo-300 dark:ring-indigo-800"
                    : "border border-dashed border-slate-300 text-slate-400 dark:border-slate-700 dark:text-slate-600"
            }`}
          >
            {t.position + 1}
          </li>
        );
      })}
    </ol>
  );
}

function TextBlock({ title, body }: { title: string; body: string }) {
  if (!body.trim()) return null;
  return (
    <section className="mt-6">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
      <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">{body}</p>
    </section>
  );
}

export default function CompetitionWorkspacePage() {
  const params = useParams<{ id: string }>();
  const competitionId = params.id;
  const router = useRouter();
  const { user, token, loading } = useAuth();

  const [ws, setWs] = useState<WorkspaceResponse | null>(null);
  const [comp, setComp] = useState<CompetitionPublic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [language, setLanguage] = useState<LanguageId>("python");
  const [code, setCode] = useState("");
  const refreshing = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [lastSub, setLastSub] = useState<SubmissionPublic | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState<string | null>(null);
  const [hiddenChars, setHiddenChars] = useState<HiddenCharacter[] | null>(null);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(true);
  const internalClipboard = useRef("");
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const monacoRef = useRef<Parameters<OnMount>[1] | null>(null);
  const decorationIds = useRef<string[]>([]);

  const refresh = useCallback(async () => {
    if (!token || refreshing.current) return;
    refreshing.current = true;
    try {
      const requestedAt = Date.now();
      const data = await workspaceApi.get(competitionId, token);
      const roundTrip = Date.now() - requestedAt;
      // Align the local clock with the server, compensating for half the round trip.
      setClockOffsetMs(Date.parse(data.server_time) + roundTrip / 2 - Date.now());
      setWs(data);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load your workspace.");
    } finally {
      refreshing.current = false;
    }
  }, [competitionId, token]);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  useEffect(() => {
    if (!token) return;
    void refresh();
    competitionsApi.get(competitionId, token).then(setComp).catch(() => undefined);
    const resync = window.setInterval(() => void refresh(), RESYNC_MS);
    return () => window.clearInterval(resync);
  }, [token, competitionId, refresh]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const serverNow = now + clockOffsetMs;
  const problem = ws?.problem ?? null;
  const integrity = comp?.integrity ?? { block_external_paste: false, require_fullscreen: false };
  const integrityRef = useRef(integrity);
  integrityRef.current = integrity;
  const { report } = useIntegrityMonitor({
    competitionId,
    token,
    problemId: problem?.id,
    active: ws?.state === "ACTIVE",
  });

  useEffect(() => {
    const sync = () => setIsFullscreen(Boolean(document.fullscreenElement));
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const onEditorMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    const node = editor.getDomNode();
    const remember = () => {
      const model = editor.getModel();
      const sel = editor.getSelection();
      if (!model || !sel) return;
      internalClipboard.current = sel.isEmpty()
        ? model.getLineContent(sel.startLineNumber) + "\n"
        : model.getValueInRange(sel);
    };
    node?.addEventListener("copy", remember, true);
    node?.addEventListener("cut", remember, true);
    editor.onDidPaste((e) => {
      const model = editor.getModel();
      if (!model) return;
      const text = model.getValueInRange(e.range);
      const norm = (t: string) => t.replace(/\s+/g, " ").trim();
      // Copying and pasting your own code inside the editor is normal and is never reported.
      if (norm(text).length < 10 || norm(text) === norm(internalClipboard.current)) return;
      if (integrityRef.current.block_external_paste) {
        editor.trigger("integrity", "undo", null);
        setPasteNotice("Pasting from outside the editor is turned off for this competition. Type your code here instead.");
        window.setTimeout(() => setPasteNotice(null), 6000);
        report({ type: "EXTERNAL_PASTE_BLOCKED", chars: text.length });
      } else {
        report({ type: "EXTERNAL_PASTE", chars: text.length });
      }
    });
  };
  const windowSeconds = comp?.problem_duration_seconds ?? 300;
  const elapsed = ws?.problem_opened_at ? (serverNow - Date.parse(ws.problem_opened_at)) / 1000 : 0;
  const problemRemaining = ws?.problem_expires_at ? (Date.parse(ws.problem_expires_at) - serverNow) / 1000 : 0;
  const sessionRemaining = ws?.session_ends_at ? (Date.parse(ws.session_ends_at) - serverNow) / 1000 : 0;

  // When either timer reaches zero, ask the server what happens next (it is the authority).
  const needsResync = ws?.state === "ACTIVE" && (problemRemaining <= 0 || sessionRemaining <= 0);
  useEffect(() => {
    if (needsResync) {
      const id = window.setTimeout(() => void refresh(), 600);
      return () => window.clearTimeout(id);
    }
  }, [needsResync, refresh]);

  // Load the saved draft (or starter code) whenever the problem or language changes.
  const draftKey = problem && user ? `nexcode:draft:${user.id}:${problem.id}:${language}` : null;
  useEffect(() => {
    if (!draftKey) return;
    setCode(readDraft(draftKey) ?? LANGUAGE_BY_ID[language].template);
  }, [draftKey, language]);

  // Mark every hidden character in red so participants can see exactly what to retype.
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    const marks = findHiddenCharacters(code).map((h) => ({
      range: new monaco.Range(h.line, h.column, h.line, h.column + 1),
      options: {
        inlineClassName: "nexcode-hidden-char",
        hoverMessage: { value: `Invisible character ${h.code}. These usually come from AI chat tools or web pages and are not allowed. Retype this spot.` },
      },
    }));
    decorationIds.current = editor.deltaDecorations(decorationIds.current, marks);
  }, [code]);

  const onCodeChange = (next: string) => {
    setCode(next);
    if (draftKey) writeDraft(draftKey, next);
  };

  const pollSubmission = useCallback(
    async (id: string) => {
      if (!token) return;
      for (let attempt = 0; attempt < 240; attempt++) {
        await new Promise((r) => window.setTimeout(r, attempt < 10 ? 500 : 1500));
        try {
          const sub = await submissionsApi.get(token, competitionId, id);
          setLastSub(sub);
          if (!IN_FLIGHT.includes(sub.status)) {
            if (sub.status === "ACCEPTED") {
              setCelebrate(
                sub.points_awarded > 0
                  ? `Accepted! +${sub.points_awarded} points. The next problem is unlocked.`
                  : "Accepted! No points this time, but the next problem is unlocked.",
              );
              window.setTimeout(() => setCelebrate(null), 6000);
              await refresh();
            }
            return;
          }
        } catch {
          /* transient network error: keep polling */
        }
      }
    },
    [token, competitionId, refresh],
  );

  const submit = async () => {
    if (!token || !problem || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    setHiddenChars(null);
    try {
      const sub = await submissionsApi.submit(token, competitionId, {
        problem_id: problem.id,
        language,
        source_code: code,
      });
      setLastSub(sub);
      await pollSubmission(sub.id);
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : "Your code couldn't be sent. Check your connection and try again.");
      const detail = err instanceof ApiError ? (err.detail as { code?: string; hidden_characters?: HiddenCharacter[] } | null) : null;
      if (detail?.code === "HIDDEN_CHARACTERS") setHiddenChars(detail.hidden_characters ?? []);
      if (err instanceof ApiError && err.status === 409) await refresh();
    } finally {
      setSubmitting(false);
    }
  };

  // Results belong to one problem: clear them when the problem changes.
  useEffect(() => {
    setLastSub((prev) => (prev && problem && prev.problem_id !== problem.id && !IN_FLIGHT.includes(prev.status) ? null : prev));
    setSubmitError(null);
  }, [problem?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const startSession = async () => {
    if (!token) return;
    setStarting(true);
    try {
      await competitionsApi.start(competitionId, token);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not start the competition.");
    } finally {
      setStarting(false);
    }
  };

  const sessionUrgent = sessionRemaining > 0 && sessionRemaining <= 600;
  const header = useMemo(
    () => (
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div className="min-w-0">
          <p className="truncate text-sm text-slate-500 dark:text-slate-400">
            {comp?.title ?? "Competition"}
            <Link href={`/leaderboard/${competitionId}`} className="ml-3 font-medium text-indigo-600 hover:underline dark:text-indigo-400">
              Leaderboard
            </Link>
          </p>
          {ws && ws.total_problems > 0 && <div className="mt-1.5"><Timeline items={ws.timeline} current={problem?.position} /></div>}
        </div>
        {ws && ws.state !== "NOT_STARTED" && (
          <dl className="flex items-center gap-6">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Score</dt>
              <dd className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">{ws.total_score}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Solved</dt>
              <dd className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                {ws.solved_count}/{ws.total_problems}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Contest time left</dt>
              <dd
                className={`flex items-center gap-1.5 font-mono text-xl font-bold tabular-nums ${
                  sessionUrgent ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-white"
                }`}
              >
                <Clock className="h-4 w-4" aria-hidden />
                {formatHms(sessionRemaining)}
              </dd>
            </div>
          </dl>
        )}
      </div>
    ),
    [comp?.title, ws, problem?.position, sessionRemaining, sessionUrgent, competitionId],
  );

  if (loading || !user || (!ws && !error)) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <Card>
          <p className="text-sm text-slate-500 dark:text-slate-400">Loading your workspace…</p>
        </Card>
      </div>
    );
  }

  if (!ws) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <Card>
          <p className="font-semibold text-slate-900 dark:text-white">The workspace couldn&apos;t be opened</p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{error}</p>
          <Link href="/dashboard" className="mt-4 inline-block text-sm font-semibold text-indigo-600 dark:text-indigo-400">
            Back to dashboard
          </Link>
        </Card>
      </div>
    );
  }

  if (ws.state !== "ACTIVE" || !problem) {
    const copy = {
      NOT_STARTED: {
        icon: <Clock className="h-6 w-6 text-indigo-500" aria-hidden />,
        title: "Ready when you are",
        body: `Starting begins your personal ${comp?.duration_minutes ?? 90}-minute timer, and it can't be paused. Problems appear one at a time; each gives you ${Math.round(windowSeconds / 60)} minutes and loses 100 points per minute.`,
      },
      FINISHED_ALL: {
        icon: <Trophy className="h-6 w-6 text-amber-500" aria-hidden />,
        title: "You've reached the end",
        body: "Every problem is either solved or its time has run out. Your score is final for this competition.",
      },
      TIME_UP: {
        icon: <Clock className="h-6 w-6 text-rose-500" aria-hidden />,
        title: "Your contest time is up",
        body: "Your timer has reached zero, so no more problems can be opened or submitted.",
      },
      CONTEST_ENDED: {
        icon: <Lock className="h-6 w-6 text-slate-500" aria-hidden />,
        title: "This competition has ended",
        body: "The organizers have closed the competition. Results are final.",
      },
      ACTIVE: { icon: null, title: "Loading next problem…", body: "" },
    }[ws.state];

    return (
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {header}
        {celebrate && (
          <p role="status" className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4" aria-hidden />
            {celebrate}
          </p>
        )}
        <div className="mx-auto mt-12 max-w-xl text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800">
            {copy.icon}
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{copy.title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{copy.body}</p>
          {ws.state === "NOT_STARTED" ? (
            <button
              type="button"
              onClick={startSession}
              disabled={starting}
              className="mt-6 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:opacity-60"
            >
              {starting ? "Starting…" : "Start my timer"}
            </button>
          ) : (
            <Link
              href="/dashboard"
              className="mt-6 inline-block rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Back to dashboard
            </Link>
          )}
          {error && <p className="mt-4 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
      {header}
      {integrity.require_fullscreen && !isFullscreen && (
        <div role="dialog" aria-modal="true" aria-labelledby="fs-title" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-6 backdrop-blur-sm">
          <div className="max-w-md rounded-2xl bg-white p-6 text-center shadow-xl dark:bg-slate-900">
            <Maximize className="mx-auto h-8 w-8 text-indigo-500" aria-hidden />
            <h2 id="fs-title" className="mt-3 text-lg font-bold text-slate-900 dark:text-white">This competition runs in full screen</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Your timers keep running. Leaving full screen is shared with the organizers.
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => void document.documentElement.requestFullscreen().catch(() => undefined)}
              className="mt-5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              Enter full screen
            </button>
          </div>
        </div>
      )}
      {celebrate && (
        <p role="status" className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" aria-hidden />
          {celebrate}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-4 py-2 text-sm text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {error} Retrying automatically.
        </p>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Problem statement */}
        <article className="min-w-0 lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto lg:pr-2">
          <Card className="mb-5 !p-4 lg:hidden">
            <PointsMeter elapsedSeconds={elapsed} maxPoints={problem.max_points} windowSeconds={windowSeconds} />
          </Card>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm text-slate-500 dark:text-slate-400">
              Problem {problem.position + 1} of {ws.total_problems}
            </span>
            <Badge variant={DIFFICULTY_BADGE[problem.difficulty]}>{problem.difficulty.toLowerCase()}</Badge>
          </div>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{problem.title}</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Time limit {problem.time_limit_ms / 1000}s, memory {Math.round(problem.memory_limit_kb / 1024)} MB
          </p>

          <p className="mt-5 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800 dark:text-slate-200">
            {problem.statement}
          </p>
          <TextBlock title="Input" body={problem.input_format} />
          <TextBlock title="Output" body={problem.output_format} />
          <TextBlock title="Constraints" body={problem.constraints} />

          {problem.sample_tests.length > 0 && (
            <section className="mt-6 space-y-4">
              {problem.sample_tests.map((t, i) => (
                <div key={i}>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Example {i + 1}</h3>
                  <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Input</p>
                      <pre className="mt-1 overflow-x-auto rounded-lg bg-slate-100 p-3 font-mono text-sm text-slate-800 dark:bg-slate-900 dark:text-slate-200">
                        {t.input || " "}
                      </pre>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Expected output</p>
                      <pre className="mt-1 overflow-x-auto rounded-lg bg-slate-100 p-3 font-mono text-sm text-slate-800 dark:bg-slate-900 dark:text-slate-200">
                        {t.expected_output}
                      </pre>
                    </div>
                  </div>
                  {t.explanation && <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{t.explanation}</p>}
                </div>
              ))}
            </section>
          )}
        </article>

        {/* Points + editor */}
        <div className="flex min-w-0 flex-col gap-4">
          <Card className="hidden !p-5 lg:block">
            <PointsMeter elapsedSeconds={elapsed} maxPoints={problem.max_points} windowSeconds={windowSeconds} />
          </Card>

          <div className="flex min-h-[420px] flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/80 lg:h-[calc(100vh-22rem)] lg:min-h-[460px]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
              <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                <span>Language</span>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguageId)}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={submit}
                disabled={submitting || !code.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-indigo-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden />
                {submitting ? "Judging…" : "Submit"}
              </button>
            </div>
            <div className="h-[440px] lg:h-auto lg:flex-1">
              <CodeEditor
                language={LANGUAGE_BY_ID[language].monaco}
                value={code}
                onChange={onCodeChange}
                onMount={onEditorMount}
              />
            </div>
            {(lastSub || submitError) && (
              <div className="border-t border-slate-200 px-4 py-3 dark:border-slate-800">
                {submitError ? (
                  <div className="space-y-2">
                    <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{submitError}</p>
                    {hiddenChars && (
                      <button
                        type="button"
                        onClick={() => {
                          onCodeChange(removeHiddenCharacters(code));
                          setHiddenChars(null);
                          setSubmitError(null);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Eraser className="h-3.5 w-3.5" aria-hidden />
                        Remove hidden characters
                      </button>
                    )}
                  </div>
                ) : lastSub ? (
                  <VerdictPanel sub={lastSub} />
                ) : null}
              </div>
            )}
            {pasteNotice && (
              <p role="alert" className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                {pasteNotice}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200 px-3 py-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                Saved in this browser as you type.
              </span>
              <span className="inline-flex items-center gap-1.5" title="Organizers review these signals; nothing is decided automatically.">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                Tab switches and outside pastes are shared with organizers.
              </span>
              <Link href={`/competition/${competitionId}/submissions`} className="ml-auto inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                <History className="h-3.5 w-3.5" aria-hidden />
                My submissions
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
