"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Code2,
  Eraser,
  FileText,
  History,
  Lock,
  Maximize,
  RefreshCw,
  Send,
  ShieldCheck,
  Terminal,
  Trophy,
} from "lucide-react";
import type { OnMount } from "@monaco-editor/react";
import { Alert, Badge, Button, Card, LoadingState, Spinner, buttonClasses } from "@/components/ui";
import { Select } from "@/components/form";
import { Dialog } from "@/components/dialog";
import { Tooltip } from "@/components/tooltip";
import { ProblemNavigator } from "@/components/problem-navigator";
import { CodeEditor } from "@/components/code-editor";
import { PointsMeter } from "@/components/points-meter";
import { SubmissionHistoryList, VerdictBadge, VerdictPanel } from "@/components/verdict";
import { ApiError, competitionsApi, submissionsApi, workspaceApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useIntegrityMonitor } from "@/hooks/use-integrity-monitor";
import { findHiddenCharacters, removeHiddenCharacters, type HiddenCharacter } from "@/lib/hidden-characters";
import { LANGUAGES, LANGUAGE_BY_ID, type LanguageId } from "@/lib/languages";
import { cn } from "@/lib/cn";
import type { CompetitionPublic } from "@/types/competition";
import type { WorkspaceResponse } from "@/types/problem";
import { IN_FLIGHT, type SubmissionPublic } from "@/types/submission";

const RESYNC_MS = 30_000;
const AI_WARNING_LIMIT = 2;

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

interface SubmissionErrorState {
  message: string;
  status?: number;
  code?: string;
  warningCount?: number;
  warningLimit?: number;
  banned?: boolean;
  hiddenCharacters?: HiddenCharacter[];
}

function toHiddenCharacterList(value: unknown): HiddenCharacter[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items: HiddenCharacter[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.line !== "number" || typeof record.column !== "number") continue;
    items.push({
      line: record.line,
      column: record.column,
      code: typeof record.code === "string" ? record.code : "",
      name: typeof record.name === "string" ? record.name : undefined,
    });
  }
  return items.length > 0 ? items : undefined;
}

function parseSubmissionError(err: unknown): SubmissionErrorState {
  if (err instanceof ApiError) {
    const raw =
      err.detail && typeof err.detail === "object" && !Array.isArray(err.detail)
        ? (err.detail as Record<string, unknown>)
        : null;
    return {
      message: err.message,
      status: err.status,
      code: typeof raw?.code === "string" ? raw.code : undefined,
      warningCount: typeof raw?.warning_count === "number" ? raw.warning_count : undefined,
      warningLimit: typeof raw?.warning_limit === "number" ? raw.warning_limit : undefined,
      banned: raw?.banned === true || raw?.code === "AI_BANNED",
      hiddenCharacters: toHiddenCharacterList(raw?.hidden_characters),
    };
  }
  return { message: "Your code couldn't be sent. Check your connection and try again." };
}

function TextBlock({ title, body }: { title: string; body: string }) {
  if (!body.trim()) return null;
  return (
    <section className="mt-6">
      <h2 className="type-card-title">{title}</h2>
      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-secondary">{body}</p>
    </section>
  );
}

function HiddenCharactersPanel({
  error,
  onLocate,
  onRemove,
}: {
  error: SubmissionErrorState;
  onLocate: (character: HiddenCharacter) => void;
  onRemove: () => void;
}) {
  const characters = error.hiddenCharacters ?? [];
  const limit = error.warningLimit ?? AI_WARNING_LIMIT;
  const title =
    error.warningCount != null
      ? `AI watermark warning ${error.warningCount} of ${limit}`
      : "Invisible characters detected";
  const warningMore = error.warningCount != null && error.warningCount < limit;

  return (
    <div role="alert" className="space-y-3 rounded-xl border border-warning-border bg-warning-soft p-3.5 text-warning-fg">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm font-semibold">{title}</p>
          <p className="mt-0.5 text-xs leading-relaxed">
            {characters.length > 0
              ? `This submission was not stored. Remove the ${
                  characters.length === 1 ? "invisible character" : `${characters.length} invisible characters`
                } listed below and submit again.`
              : error.message}
            {warningMore && " One more detection bans you from this competition."}
          </p>
        </div>
      </div>

      {characters.length > 0 && (
        <ul className="space-y-1.5" aria-label="Detected invisible characters">
          {characters.map((character, index) => (
            <li
              key={`${character.line}-${character.column}-${index}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning-border/70 bg-surface/80 px-2.5 py-1.5 text-xs text-ink"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-mono font-semibold text-ink">
                  Line {character.line}, column {character.column}
                </span>
                {character.name && <span className="text-ink-secondary">{character.name}</span>}
                {character.code && (
                  <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] text-ink-secondary">
                    {character.code}
                  </code>
                )}
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={() => onLocate(character)}>
                Show in editor
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onRemove}>
          <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
          Remove all hidden characters
        </Button>
        <span className="text-[11px] leading-snug opacity-80">
          Cleans them from the editor; review the affected lines before submitting again.
        </span>
      </div>
    </div>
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
  const [submitPhase, setSubmitPhase] = useState<"idle" | "sending" | "judging">("idle");
  const submitting = submitPhase !== "idle";
  const [lastSub, setLastSub] = useState<SubmissionPublic | null>(null);
  const [submissionError, setSubmissionError] = useState<SubmissionErrorState | null>(null);
  const [history, setHistory] = useState<SubmissionPublic[] | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const historyRequestRef = useRef(0);
  const [celebrate, setCelebrate] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [online, setOnline] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [splitPct, setSplitPct] = useState(34);
  const [editorReady, setEditorReady] = useState(0);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const draggingSplitRef = useRef(false);
  const activeProblemIdRef = useRef<string | undefined>(undefined);
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const monacoRef = useRef<Parameters<OnMount>[1] | null>(null);
  const decorationIds = useRef<string[]>([]);

  const refresh = useCallback(async () => {
    if (!token || refreshing.current) return;
    refreshing.current = true;
    setSyncing(true);
    try {
      const requestedAt = Date.now();
      const data = await workspaceApi.get(competitionId, token);
      const roundTrip = Date.now() - requestedAt;
      // Align the local clock with the server, compensating for half the round trip.
      setClockOffsetMs(Date.parse(data.server_time) + roundTrip / 2 - Date.now());
      setWs(data);
      setLastSyncedAt(new Date());
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setWs(null);
      setError(err instanceof ApiError ? err.message : "Could not load your workspace.");
    } finally {
      refreshing.current = false;
      setSyncing(false);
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

  // There is no workspace WebSocket: reflect the real browser connection state
  // and re-run the regular REST sync as soon as the connection returns.
  useEffect(() => {
    const syncOnline = () => {
      const isOnline = navigator.onLine;
      setOnline(isOnline);
      if (isOnline && token) void refresh();
    };
    setOnline(navigator.onLine);
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, [token, refresh]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const serverNow = now + clockOffsetMs;
  const problem = ws?.problem ?? null;
  const problemId = problem?.id;
  activeProblemIdRef.current = problemId;
  const integrity = comp?.integrity ?? { block_external_paste: false, require_fullscreen: false };
  const myRegistration = comp?.my_registration;
  const aiWarnings = myRegistration?.ai_warnings ?? 0;
  const isBanned = Boolean(myRegistration?.is_banned);

  useIntegrityMonitor({
    competitionId,
    token,
    problemId,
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
    setEditorReady((value) => value + 1);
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

  const hiddenInCode = useMemo(() => findHiddenCharacters(code), [code]);

  // Mark every hidden character in red so participants can see exactly what to retype.
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    const marks = hiddenInCode.map((h) => ({
      range: new monaco.Range(h.line, h.column, h.line, h.column + 1),
      options: {
        inlineClassName: "nexcode-hidden-char",
        hoverMessage: {
          value: `Invisible character ${h.code}. These usually come from AI chat tools or web pages and are not allowed. Retype this spot.`,
        },
      },
    }));
    decorationIds.current = editor.deltaDecorations(decorationIds.current, marks);
  }, [hiddenInCode, editorReady]);

  const mergeHistorySubmission = useCallback((sub: SubmissionPublic) => {
    if (activeProblemIdRef.current !== sub.problem_id) return;
    setHistory((prev) => {
      const list = prev ?? [];
      const exists = list.some((item) => item.id === sub.id);
      return exists ? list.map((item) => (item.id === sub.id ? sub : item)) : [sub, ...list];
    });
  }, []);

  const loadHistory = useCallback(
    async (pid: string) => {
      if (!token) return;
      const requestId = ++historyRequestRef.current;
      setHistoryError(null);
      try {
        const res = await submissionsApi.list(token, competitionId, pid);
        if (historyRequestRef.current !== requestId) return;
        setHistory(res.items);
      } catch (err) {
        if (historyRequestRef.current !== requestId) return;
        setHistoryError(err instanceof ApiError ? err.message : "Could not load submission history.");
        setHistory((prev) => prev ?? []);
      }
    },
    [token, competitionId],
  );

  useEffect(() => {
    setHistory(null);
    setHistoryError(null);
    if (!problemId) return;
    void loadHistory(problemId);
    return () => {
      historyRequestRef.current += 1;
    };
  }, [problemId, loadHistory]);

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
          mergeHistorySubmission(sub);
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
            if (activeProblemIdRef.current === sub.problem_id) void loadHistory(sub.problem_id);
            return;
          }
        } catch {
          /* transient network error: keep polling */
        }
      }
    },
    [token, competitionId, refresh, mergeHistorySubmission, loadHistory],
  );

  const submit = async () => {
    if (!token || !problem || submitting) return;
    const submittedProblemId = problem.id;
    setSubmitPhase("sending");
    setSubmissionError(null);
    try {
      const sub = await submissionsApi.submit(token, competitionId, {
        problem_id: submittedProblemId,
        language,
        source_code: code,
      });
      setLastSub(sub);
      mergeHistorySubmission(sub);
      setSubmitPhase("judging");
      await pollSubmission(sub.id);
    } catch (err) {
      const parsed = parseSubmissionError(err);
      setSubmissionError(parsed);
      if (parsed.status === 403 || parsed.status === 409 || parsed.code === "HIDDEN_CHARACTERS") {
        await competitionsApi.get(competitionId, token).then(setComp).catch(() => undefined);
        await refresh();
      }
    } finally {
      setSubmitPhase("idle");
    }
  };

  // Results belong to one problem: clear them when the problem changes.
  useEffect(() => {
    setLastSub((prev) => (prev && problem && prev.problem_id !== problem.id && !IN_FLIGHT.includes(prev.status) ? null : prev));
    setSubmissionError(null);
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

  useEffect(
    () => () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    },
    [],
  );

  const updateSplitFromClientX = (clientX: number) => {
    const rect = splitContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const minPct = Math.max(25, Math.min(50, (300 / rect.width) * 100));
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.min(50, Math.max(minPct, pct)));
  };

  const onSplitPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    draggingSplitRef.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture unsupported */
    }
    updateSplitFromClientX(event.clientX);
  };

  const onSplitPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSplitRef.current) return;
    updateSplitFromClientX(event.clientX);
  };

  const endSplitDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSplitRef.current) return;
    draggingSplitRef.current = false;
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      /* pointer capture unsupported */
    }
  };

  const onSplitKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    let next = splitPct;
    if (event.key === "ArrowLeft") next -= event.shiftKey ? 5 : 2;
    else if (event.key === "ArrowRight") next += event.shiftKey ? 5 : 2;
    else if (event.key === "Home") next = 25;
    else if (event.key === "End") next = 50;
    else return;
    event.preventDefault();
    setSplitPct(Math.min(50, Math.max(25, next)));
  };

  const revealHiddenCharacter = (character: HiddenCharacter) => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    editor.setSelection({
      startLineNumber: character.line,
      startColumn: character.column,
      endLineNumber: character.line,
      endColumn: character.column + 1,
    });
    editor.revealPositionInCenter({ lineNumber: character.line, column: character.column });
  };

  const removeAllHiddenCharacters = () => {
    onCodeChange(removeHiddenCharacters(code));
    setSubmissionError(null);
  };

  const sessionActive = ws?.state === "ACTIVE";
  const sessionCritical = sessionActive && sessionRemaining <= 120;
  const sessionWarning = sessionActive && !sessionCritical && sessionRemaining <= 600;
  const sessionTone = sessionCritical ? "critical" : sessionWarning ? "warning" : "normal";

  const syncLabel = !online
    ? "Offline · retrying"
    : syncing
      ? "Syncing…"
      : error
        ? "Sync failed · retrying"
        : lastSyncedAt
          ? `Synced ${lastSyncedAt.toLocaleTimeString()}`
          : "Waiting for sync";

  const header = ws ? (
    <Card padding="none" className="shrink-0 p-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="type-label">Competition workspace</p>
            <span className="text-ink-muted" aria-hidden="true">
              /
            </span>
            <Link
              href={`/leaderboard/${competitionId}`}
              className="rounded-sm text-xs font-semibold text-brand-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              Leaderboard
            </Link>
          </div>
          <p className="mt-0.5 truncate text-base font-bold text-ink">{comp?.title ?? "Competition"}</p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {ws.state !== "NOT_STARTED" && (
            <dl className="flex flex-wrap items-stretch gap-2" aria-label="Competition status">
              <div className="rounded-xl border border-line bg-surface-muted/50 px-3 py-1.5">
                <dt className="type-label">Score</dt>
                <dd className="font-mono text-lg font-bold leading-tight tabular-nums text-ink">{ws.total_score}</dd>
              </div>
              <div className="rounded-xl border border-line bg-surface-muted/50 px-3 py-1.5">
                <dt className="type-label">Solved</dt>
                <dd className="font-mono text-lg font-bold leading-tight tabular-nums text-ink">
                  {ws.solved_count}/{ws.total_problems}
                </dd>
              </div>
              {sessionActive && (
                <div
                  className={cn(
                    "rounded-xl border px-3 py-1.5",
                    sessionTone === "critical"
                      ? "border-danger-border bg-danger-soft text-danger-fg"
                      : sessionTone === "warning"
                        ? "border-warning-border bg-warning-soft text-warning-fg"
                        : "border-brand-600 bg-brand-600 text-white",
                  )}
                >
                  <dt className="type-label flex items-center gap-1 text-current opacity-80">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    Contest timer
                  </dt>
                  <dd className="flex items-baseline gap-1.5 font-mono text-lg font-bold leading-tight tabular-nums">
                    <span>{formatHms(sessionRemaining)}</span>
                    {sessionCritical && (
                      <span className="text-[10px] font-semibold uppercase tracking-wide">Final 2 min</span>
                    )}
                    {sessionWarning && (
                      <span className="text-[10px] font-semibold uppercase tracking-wide">Ends soon</span>
                    )}
                  </dd>
                </div>
              )}
            </dl>
          )}

          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-muted/60 px-2.5 py-1.5 text-[11px] font-medium text-ink-secondary">
              <RefreshCw
                className={cn("h-3 w-3 shrink-0", syncing && "animate-spin motion-reduce:animate-none")}
                aria-hidden="true"
              />
              {syncLabel}
              {online && !error && <span className="hidden text-ink-muted sm:inline">· auto 30s</span>}
            </span>
            <Tooltip
              content="Refresh workspace now. The workspace also syncs automatically every 30 seconds; timers follow server time."
              side="bottom"
            >
              <button
                type="button"
                onClick={() => void refresh()}
                disabled={syncing || !online}
                aria-label="Refresh workspace now"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", syncing && "animate-spin motion-reduce:animate-none")}
                  aria-hidden="true"
                />
              </button>
            </Tooltip>
          </div>
        </div>
      </div>

      {(ws.state !== "ACTIVE" || ws.total_problems === 0) && (
        <div className="mt-3 border-t border-line pt-3">
          {ws.total_problems > 0 ? (
            <>
              <p className="type-label mb-1.5">Problems</p>
              <ProblemNavigator items={ws.timeline} current={problem?.position} showLegend />
            </>
          ) : (
            <p className="type-body-sm">No problems published yet.</p>
          )}
        </div>
      )}
    </Card>
  ) : null;

  if (loading || !user || (!ws && !error)) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingState message="Loading your workspace…" />
      </div>
    );
  }

  if (!ws) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <Card>
          <Alert
            variant="warning"
            title={
              isBanned
                ? "You are banned from this competition"
                : !online
                  ? "You're offline"
                  : "The workspace couldn't be opened"
            }
          >
            <p>
              {isBanned
                ? myRegistration?.ban_reason ||
                  "A second AI watermark detection removed your access to this competition."
                : !online
                  ? "Reconnect to load your competition workspace. Saved browser drafts remain on this device."
                  : error}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {!isBanned && (
                <Button variant="primary" size="sm" loading={syncing} onClick={() => void refresh()}>
                  Try again
                </Button>
              )}
              <Link
                href="/dashboard"
                className={buttonClasses({ variant: "secondary", size: "sm" })}
              >
                Back to dashboard
              </Link>
            </div>
          </Alert>
        </Card>
      </div>
    );
  }

  if (ws.state !== "ACTIVE" || !problem) {
    const copy = {
      NOT_STARTED: {
        icon: <Clock className="h-6 w-6 text-brand-fg" aria-hidden="true" />,
        title: "Ready when you are",
        body: `Starting begins your personal ${comp?.duration_minutes ?? 90}-minute timer, and it can't be paused. Problems appear one at a time; each gives you ${Math.round(windowSeconds / 60)} minutes and loses 100 points per minute.`,
      },
      FINISHED_ALL: {
        icon: <Trophy className="h-6 w-6 text-warning-fg" aria-hidden="true" />,
        title: "You've reached the end",
        body: "Every problem is either solved or its time has run out. Your score is final for this competition.",
      },
      TIME_UP: {
        icon: <Clock className="h-6 w-6 text-danger-fg" aria-hidden="true" />,
        title: "Your contest time is up",
        body: "Your timer has reached zero, so no more problems can be opened or submitted.",
      },
      CONTEST_ENDED: {
        icon: <Lock className="h-6 w-6 text-ink-muted" aria-hidden="true" />,
        title: "This competition has ended",
        body: "The organizers have closed the competition. Results are final.",
      },
      ACTIVE: { icon: null, title: "Loading next problem…", body: "" },
    }[ws.state];

    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col px-3 py-4 sm:px-5 lg:px-6">
        {header}
        {celebrate && (
          <Alert variant="success" className="mt-3">
            {celebrate}
          </Alert>
        )}
        <div className="mx-auto mt-10 w-full max-w-xl text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-muted">
            {copy.icon}
          </div>
          <h1 className="mt-4 type-page-title">{copy.title}</h1>
          <p className="mt-2 type-body">{copy.body}</p>
          {ws.state === "NOT_STARTED" ? (
            <Button className="mt-6" size="lg" loading={starting} onClick={startSession}>
              {starting ? "Starting…" : "Start my timer"}
            </Button>
          ) : (
            <Link href="/dashboard" className={buttonClasses({ variant: "secondary", size: "lg", className: "mt-6" })}>
              Back to dashboard
            </Link>
          )}
          {!online ? (
            <Alert variant="warning" className="mt-4 text-left">
              You&apos;re offline. Saved browser drafts remain on this device, and the workspace will resync when
              the connection returns.
            </Alert>
          ) : error ? (
            <Alert variant="danger" className="mt-4 text-left">
              {error} Retrying automatically every 30 seconds.
            </Alert>
          ) : null}
        </div>
      </div>
    );
  }

  const hiddenError =
    submissionError &&
    !submissionError.banned &&
    (submissionError.code === "HIDDEN_CHARACTERS" || (submissionError.hiddenCharacters?.length ?? 0) > 0);

  let outputBadge: React.ReactNode;
  if (submissionError) {
    outputBadge = (
      <Badge variant="danger">{submissionError.code === "HIDDEN_CHARACTERS" ? "Needs fix" : "Error"}</Badge>
    );
  } else if (submitPhase === "sending") {
    outputBadge = (
      <Badge variant="brand" dot>
        Submitting
      </Badge>
    );
  } else if (submitPhase === "judging" && !lastSub) {
    outputBadge = (
      <Badge variant="brand" dot>
        Judging
      </Badge>
    );
  } else if (lastSub) {
    outputBadge = <VerdictBadge status={lastSub.status} />;
  } else {
    outputBadge = <Badge>Ready</Badge>;
  }

  return (
    <div className="mx-auto flex w-full max-w-[1760px] flex-col px-3 py-3 sm:px-5 sm:py-4 lg:h-[calc(100dvh-65px)] lg:px-6">
      {header}

      {aiWarnings > 0 && !isBanned && (
        <Alert variant="warning" className="mt-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
              <p className="font-semibold">
                AI watermark warning {aiWarnings} of {AI_WARNING_LIMIT}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed">
                Invisible AI-style characters were detected in your code. One more detection bans you from this
                competition.
              </p>
            </div>
            <div
              className="flex shrink-0 items-center gap-1"
              role="img"
              aria-label={`${aiWarnings} of ${AI_WARNING_LIMIT} warnings used`}
            >
              {Array.from({ length: AI_WARNING_LIMIT }, (_, index) => (
                <span
                  key={index}
                  className={cn(
                    "h-2.5 w-6 rounded-full",
                    index < aiWarnings ? "bg-warning" : "bg-warning/25",
                  )}
                  aria-hidden="true"
                />
              ))}
            </div>
          </div>
        </Alert>
      )}

      <Dialog
        open={integrity.require_fullscreen && !isFullscreen}
        onClose={() => undefined}
        dismissible={false}
        showCloseButton={false}
        size="sm"
        title="This competition runs in full screen"
        description="Your timers keep running. Leaving full screen is shared with the organizers."
        footer={
          <Button
            onClick={() => void document.documentElement.requestFullscreen().catch(() => undefined)}
          >
            <Maximize className="h-4 w-4" aria-hidden="true" />
            Enter full screen
          </Button>
        }
      >
        <Alert variant="warning">
          Full screen is required while the contest is active. This gate stays open until full
          screen is enabled.
        </Alert>
      </Dialog>

      {celebrate && (
        <Alert variant="success" className="mt-3 shrink-0">
          {celebrate}
        </Alert>
      )}
      {!online && (
        <Alert variant="warning" className="mt-3 shrink-0">
          You&apos;re offline. Your code is still saved in this browser; the workspace will retry and resync
          automatically when the connection returns.
        </Alert>
      )}
      {online && error && (
        <Alert variant="danger" className="mt-3 shrink-0">
          {error} Retrying automatically every 30 seconds. Drafts remain saved in this browser.
        </Alert>
      )}

      <Card padding="none" className="mt-3 shrink-0 px-4 py-2.5">
        <PointsMeter elapsedSeconds={elapsed} maxPoints={problem.max_points} windowSeconds={windowSeconds} />
      </Card>

      <div
        ref={splitContainerRef}
        className="workspace-grid mt-3 min-h-0 lg:flex-1"
        style={{ "--workspace-split": `${splitPct}%` } as React.CSSProperties}
      >
        {/* Problem navigation + description */}
        <article aria-labelledby="problem-title" className="flex min-h-0 min-w-0 flex-col lg:h-full">
          <Card padding="none" className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-muted/40 px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                <span className="type-label">
                  Problem {problem.position + 1} of {ws.total_problems}
                </span>
              </div>
              <Badge variant={DIFFICULTY_BADGE[problem.difficulty]}>{problem.difficulty.toLowerCase()}</Badge>
            </div>

            {ws.timeline.length > 0 && (
              <div className="border-b border-line px-4 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="type-label">Problem map</p>
                  <span className="text-[11px] text-ink-muted">Unlock in order</span>
                </div>
                <ProblemNavigator
                  items={ws.timeline}
                  current={problem.position}
                  showLegend
                  className="mt-2"
                />
              </div>
            )}

            <div className="min-h-0 flex-1 overscroll-contain px-5 py-4 lg:overflow-y-auto">
              <h1 id="problem-title" className="type-page-title">
                {problem.title}
              </h1>
              <p className="mt-1.5 type-body-sm">
                Time limit: {problem.time_limit_ms / 1000}s · Memory limit:{" "}
                {Math.round(problem.memory_limit_kb / 1024)} MB
              </p>

              <p className="mt-5 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-ink-secondary">
                {problem.statement}
              </p>
              <TextBlock title="Input" body={problem.input_format} />
              <TextBlock title="Output" body={problem.output_format} />
              <TextBlock title="Constraints" body={problem.constraints} />

              {problem.sample_tests.length > 0 && (
                <section className="mt-6 space-y-4" aria-label="Examples">
                  <h2 className="type-card-title">Examples</h2>
                  {problem.sample_tests.map((t, i) => (
                    <div key={i} className="rounded-xl border border-line bg-surface-muted/30 p-3">
                      <h3 className="type-label">Example {i + 1}</h3>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <div className="min-w-0">
                          <p className="mb-1 text-xs font-medium text-ink-secondary">Input</p>
                          <pre
                            tabIndex={0}
                            aria-label={`Example ${i + 1} input`}
                            className="overflow-x-auto rounded-lg border border-line bg-surface p-2.5 font-mono text-xs leading-relaxed text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                          >
                            {t.input || " "}
                          </pre>
                        </div>
                        <div className="min-w-0">
                          <p className="mb-1 text-xs font-medium text-ink-secondary">Expected output</p>
                          <pre
                            tabIndex={0}
                            aria-label={`Example ${i + 1} expected output`}
                            className="overflow-x-auto rounded-lg border border-line bg-surface p-2.5 font-mono text-xs leading-relaxed text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                          >
                            {t.expected_output}
                          </pre>
                        </div>
                      </div>
                      {t.explanation && (
                        <p className="mt-2 text-xs leading-relaxed text-ink-secondary">{t.explanation}</p>
                      )}
                    </div>
                  ))}
                </section>
              )}
            </div>
          </Card>
        </article>

        {/* Resizable divider */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize problem panel"
          aria-valuemin={25}
          aria-valuemax={50}
          aria-valuenow={Math.round(splitPct)}
          aria-valuetext={`${Math.round(splitPct)}% problem panel, ${100 - Math.round(splitPct)}% workspace`}
          tabIndex={0}
          title="Drag to resize · arrow keys when focused · double-click to reset"
          onPointerDown={onSplitPointerDown}
          onPointerMove={onSplitPointerMove}
          onPointerUp={endSplitDrag}
          onPointerCancel={endSplitDrag}
          onDoubleClick={() => setSplitPct(34)}
          onKeyDown={onSplitKeyDown}
          className="group hidden min-h-0 cursor-col-resize touch-none select-none items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus lg:flex"
        >
          <span
            className="h-10 w-1 rounded-full bg-line-strong transition-colors group-hover:bg-brand-500 group-focus-visible:bg-brand-500"
            aria-hidden="true"
          />
        </div>

        {/* Editor + output */}
        <div className="flex min-h-0 min-w-0 flex-col gap-3 lg:h-full">
          <Card
            padding="none"
            className="flex flex-col overflow-hidden lg:min-h-[200px] lg:flex-1"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-muted/40 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <Code2 className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                <span className="type-label hidden sm:inline">Editor</span>
                <Select
                  aria-label="Programming language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguageId)}
                  containerClassName="w-36 sm:w-40"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </Select>
              </div>
              <Button
                type="button"
                size="sm"
                className="min-w-[8.5rem]"
                onClick={() => void submit()}
                disabled={submitting || !code.trim() || !online}
                loading={submitting}
              >
                {submitPhase === "idle" && <Send className="h-3.5 w-3.5" aria-hidden="true" />}
                {submitPhase === "sending" ? "Submitting…" : submitPhase === "judging" ? "Judging…" : "Submit solution"}
              </Button>
            </div>

            <div className="h-[min(55dvh,420px)] min-h-[260px] min-w-0 lg:h-auto lg:min-h-0 lg:flex-1">
              <CodeEditor
                language={LANGUAGE_BY_ID[language].monaco}
                value={code}
                onChange={onCodeChange}
                onMount={onEditorMount}
                disableClipboard={user.role === "PARTICIPANT"}
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-3 py-2 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                Draft saved in this browser.
              </span>
              {hiddenInCode.length > 0 && (
                <span className="inline-flex items-center gap-1.5 text-warning-fg">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  {hiddenInCode.length} invisible {hiddenInCode.length === 1 ? "character" : "characters"} highlighted
                  <button
                    type="button"
                    onClick={removeAllHiddenCharacters}
                    aria-label={`Remove ${hiddenInCode.length} invisible ${
                      hiddenInCode.length === 1 ? "character" : "characters"
                    } from the editor`}
                    className="rounded px-1 font-semibold underline underline-offset-2 hover:text-warning-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    Remove
                  </button>
                </span>
              )}
              <Tooltip content="Organizers review these signals; nothing is decided automatically.">
                <span
                  tabIndex={0}
                  className="inline-flex items-center gap-1.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {user.role === "PARTICIPANT"
                    ? "Tab switches are shared with organizers. Copy and paste are disabled."
                    : "Staff testing mode: clipboard access is enabled."}
                </span>
              </Tooltip>
              <Link
                href={`/competition/${competitionId}/submissions`}
                className="ml-auto inline-flex items-center gap-1 rounded-sm font-medium text-brand-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                My submissions
              </Link>
            </div>
          </Card>

          <Card
            padding="none"
            className="flex max-h-[min(55dvh,520px)] shrink-0 flex-col overflow-hidden lg:max-h-[42%] lg:min-h-[132px]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-muted/40 px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <Terminal className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                <h2 className="type-card-title">Output &amp; verdict</h2>
              </div>
              {outputBadge}
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3.5">
              {submissionError ? (
                hiddenError ? (
                  <HiddenCharactersPanel
                    error={submissionError}
                    onLocate={revealHiddenCharacter}
                    onRemove={removeAllHiddenCharacters}
                  />
                ) : (
                  <Alert
                    variant="danger"
                    title={submissionError.banned ? "Your access is suspended" : "Submission failed"}
                  >
                    {submissionError.message}
                  </Alert>
                )
              ) : submitPhase === "sending" ? (
                <div role="status" className="rounded-xl border border-line bg-surface-muted/40 p-4">
                  <div className="flex items-start gap-3">
                    <Spinner size="md" decorative className="mt-0.5 text-brand-fg" />
                    <div>
                      <p className="text-sm font-semibold text-ink">Submitting your solution…</p>
                      <p className="mt-0.5 type-body-sm">Sending your code to the server.</p>
                    </div>
                  </div>
                </div>
              ) : lastSub ? (
                <div className="rounded-xl border border-line bg-surface-muted/30 p-3.5">
                  <VerdictPanel sub={lastSub} />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-surface-muted/30 px-4 py-6 text-center">
                  <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-surface-muted text-ink-muted">
                    <Terminal className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <p className="text-sm font-semibold text-ink">Ready to submit</p>
                  <p className="mt-1 max-w-xs type-body-sm">
                    Write your solution in the editor, then press{" "}
                    <span className="font-medium text-ink-secondary">Submit solution</span>. The judge verdict
                    appears here.
                  </p>
                </div>
              )}

              <section aria-labelledby="history-title" className="border-t border-line pt-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 id="history-title" className="type-label">
                    Recent attempts · this problem
                  </h3>
                  {history && history.length > 0 && (
                    <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                      {history.length} {history.length === 1 ? "attempt" : "attempts"}
                    </span>
                  )}
                </div>
                <SubmissionHistoryList
                  items={history ?? []}
                  activeId={lastSub?.id}
                  loading={history === null && !historyError}
                  error={historyError}
                />
              </section>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
