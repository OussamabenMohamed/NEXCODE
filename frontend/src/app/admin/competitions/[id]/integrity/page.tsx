"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Info } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { ApiError, integrityApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { IntegritySettings } from "@/types/competition";
import type { IntegrityEvent, ParticipantRisk, ReviewStatus, Severity } from "@/types/integrity";
import type { SubmissionDetail } from "@/types/submission";

const SEVERITY_BADGE: Record<Severity, "neutral" | "warning" | "danger"> = { LOW: "neutral", MEDIUM: "warning", HIGH: "danger" };

const EVENT_COPY: Record<string, string> = {
  TAB_HIDDEN: "Switched away from the tab",
  WINDOW_BLUR: "Window lost focus",
  FULLSCREEN_EXIT: "Left full screen",
  EXTERNAL_PASTE: "Pasted text from outside the editor",
  EXTERNAL_PASTE_BLOCKED: "Tried to paste from outside (blocked)",
  AI_WATERMARK: "Invisible AI-style characters detected (warning/ban)",
  CODE_SIMILARITY: "Accepted code very similar to another participant",
  FAST_SOLVE: "Long solution accepted unusually fast",
  LARGE_REWRITE: "Code replaced wholesale after failed attempts",
  BURST_SUBMIT: "Many submissions within a minute",
  MULTI_ACCOUNT: "Same browser used by another account",
};

function describe(ev: IntegrityEvent): string {
  const d = ev.details as Record<string, number | string | undefined>;
  switch (ev.type) {
    case "TAB_HIDDEN":
      return d.duration_ms ? `away for ${Math.round(Number(d.duration_ms) / 1000)} s` : "";
    case "EXTERNAL_PASTE":
    case "EXTERNAL_PASTE_BLOCKED":
      return d.chars ? `${d.chars} characters` : "";
    case "CODE_SIMILARITY":
      return `${Math.round(Number(d.similarity) * 100)}% similar to @${d.similar_to}`;
    case "FAST_SOLVE":
      return `${d.bytes} bytes in ${d.seconds} s`;
    case "MULTI_ACCOUNT":
      return `shared with @${d.shared_browser_with}`;
    case "AI_WATERMARK": {
      const chars = d.characters as unknown as Record<string, number> | undefined;
      const summary = chars ? Object.entries(chars).map(([k, v]) => `${v}× ${k}`).join(", ") : "";
      const warning = d.warning_count ? `warning ${d.warning_count}/2` : "";
      const banned = d.banned ? "banned" : "";
      return [summary, warning, banned].filter(Boolean).join(" — ");
    }
    default:
      return "";
  }
}

export default function IntegrityReviewPage() {
  const { id: competitionId } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, token, loading } = useAuth();
  const isStaff = user?.role === "ADMIN" || user?.role === "ORGANIZER";

  const [settings, setSettings] = useState<IntegritySettings | null>(null);
  const [people, setPeople] = useState<ParticipantRisk[] | null>(null);
  const [selected, setSelected] = useState<ParticipantRisk | null>(null);
  const [events, setEvents] = useState<IntegrityEvent[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [compare, setCompare] = useState<[SubmissionDetail & { username: string }, SubmissionDetail & { username: string }] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [s, p] = await Promise.all([integrityApi.getSettings(token, competitionId), integrityApi.summary(token, competitionId)]);
      setSettings(s);
      setPeople(p.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load integrity data.");
    }
  }, [token, competitionId]);

  useEffect(() => {
    if (!loading && (!user || !isStaff)) router.replace(user ? "/dashboard" : "/login");
  }, [loading, user, isStaff, router]);
  useEffect(() => {
    if (token && isStaff) void load();
  }, [token, isStaff, load]);

  const openPerson = async (p: ParticipantRisk) => {
    if (!token) return;
    setSelected(p);
    setCompare(null);
    setEvents((await integrityApi.events(token, competitionId, p.user_id)).items);
  };

  const review = async (ev: IntegrityEvent, status: ReviewStatus) => {
    if (!token) return;
    try {
      const updated = await integrityApi.review(token, ev.id, status, notes[ev.id] ?? ev.review_notes);
      setEvents((list) => list.map((e) => (e.id === ev.id ? updated : e)));
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save the review.");
    }
  };

  const showCompare = async (ev: IntegrityEvent) => {
    if (!token) return;
    const d = ev.details as { submission_id?: string; other_submission_id?: string };
    if (!d.submission_id || !d.other_submission_id) return;
    const [a, b] = await Promise.all([
      integrityApi.submission(token, competitionId, d.submission_id),
      integrityApi.submission(token, competitionId, d.other_submission_id),
    ]);
    setCompare([a, b]);
  };

  const saveSettings = async (next: IntegritySettings) => {
    if (!token) return;
    setSettings(next);
    try {
      await integrityApi.saveSettings(token, competitionId, next);
      setSaved("Settings saved.");
      window.setTimeout(() => setSaved(null), 2500);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save settings.");
    }
  };

  if (loading || !user || !isStaff) return null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link href="/admin/competitions" className="text-sm font-medium text-indigo-600 dark:text-indigo-400">
        Back to competitions
      </Link>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Integrity review</h1>
      <p className="mt-1 flex max-w-3xl items-start gap-2 text-sm text-slate-600 dark:text-slate-400">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        These are signals, not proof. Shared rooms, slow laptops and simple problems all create false alarms. AI watermark
        detections follow a two-strike policy (warning, then ban); everything else here is advisory and you decide what to do
        after talking to the participant.
      </p>
      {error && <p role="alert" className="mt-4 text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      {settings && (
        <Card className="mt-6">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Rules for this competition</h2>
          <div className="mt-3 space-y-3">
            <div className="text-sm text-slate-800 dark:text-slate-200">
              <p className="font-medium">Copy and paste is always disabled for participants</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                The contest editor blocks copy, cut, paste, drag-and-drop, and the context menu.
                Organizers and administrators keep clipboard access while testing.
              </p>
            </div>
            <label className="flex items-start gap-3 text-sm text-slate-800 dark:text-slate-200">
              <input type="checkbox" className="mt-1 h-4 w-4" checked={settings.require_fullscreen}
                onChange={(e) => saveSettings({ ...settings, require_fullscreen: e.target.checked })} />
              <span>
                Require full screen
                <span className="block text-xs text-slate-500 dark:text-slate-400">The editor is covered until the participant returns to full screen.</span>
              </span>
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Always on: invisible characters (typical of text copied from AI chat tools) are refused
              with the exact position. The first detection is warning 1 of 2; the second bans the
              participant from this competition.
            </p>
            {saved && <p role="status" className="text-xs text-emerald-600 dark:text-emerald-400">{saved}</p>}
          </div>
        </Card>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <Card className="!p-0">
          <h2 className="border-b border-slate-200 px-5 py-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-white">
            Participants with signals
          </h2>
          {people === null ? (
            <p className="p-5 text-sm text-slate-500">Loading…</p>
          ) : people.length === 0 ? (
            <p className="p-5 text-sm text-slate-500 dark:text-slate-400">No signals recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {people.map((p) => (
                <li key={p.user_id}>
                  <button type="button" onClick={() => openPerson(p)} aria-pressed={selected?.user_id === p.user_id}
                    className={`w-full px-5 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ${selected?.user_id === p.user_id ? "bg-indigo-50 dark:bg-indigo-950/40" : ""}`}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">@{p.username}</span>
                      {p.flagged > 0 && <Badge variant="danger">flagged</Badge>}
                    </span>
                    <span className="mt-1 flex gap-1.5 text-xs">
                      {p.high > 0 && <Badge variant="danger">{p.high} high</Badge>}
                      {p.medium > 0 && <Badge variant="warning">{p.medium} medium</Badge>}
                      {p.low > 0 && <Badge>{p.low} low</Badge>}
                      <span className="ml-auto text-slate-500">{p.open} to review</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="min-w-0">
          {!selected ? (
            <div className="flex h-full min-h-48 items-center justify-center rounded-2xl border border-dashed border-slate-300 p-10 text-sm text-slate-500 dark:border-slate-700">
              Select a participant to see what was recorded.
            </div>
          ) : (
            <Card>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">@{selected.username}</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">{selected.full_name}</p>
              <ol className="mt-4 space-y-3">
                {events.map((ev) => (
                  <li key={ev.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={SEVERITY_BADGE[ev.severity]}>{ev.severity.toLowerCase()}</Badge>
                      <span className="text-sm font-medium text-slate-900 dark:text-white">{EVENT_COPY[ev.type] ?? ev.type}</span>
                      <span className="text-xs text-slate-500">{describe(ev)}</span>
                      <span className="ml-auto text-xs text-slate-500">{new Date(ev.created_at).toLocaleTimeString()}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input aria-label="Review note" placeholder="Note (optional)" defaultValue={ev.review_notes}
                        onChange={(e) => setNotes((n) => ({ ...n, [ev.id]: e.target.value }))}
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                      {ev.type === "CODE_SIMILARITY" && (
                        <button type="button" onClick={() => showCompare(ev)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold dark:border-slate-700 dark:text-slate-200">
                          Compare code
                        </button>
                      )}
                      <button type="button" onClick={() => review(ev, "DISMISSED")} aria-pressed={ev.review_status === "DISMISSED"}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${ev.review_status === "DISMISSED" ? "bg-slate-700 text-white" : "border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200"}`}>
                        Dismiss
                      </button>
                      <button type="button" onClick={() => review(ev, "FLAGGED")} aria-pressed={ev.review_status === "FLAGGED"}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${ev.review_status === "FLAGGED" ? "bg-rose-600 text-white" : "border border-rose-300 text-rose-700 dark:border-rose-800 dark:text-rose-300"}`}>
                        Flag
                      </button>
                    </div>
                    {ev.reviewed_by && (
                      <p className="mt-1.5 text-xs text-slate-500">{ev.review_status.toLowerCase()} by @{ev.reviewed_by}</p>
                    )}
                  </li>
                ))}
              </ol>
            </Card>
          )}
          {compare && (
            <Card className="mt-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Side by side</h3>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {compare.map((sub) => (
                  <div key={sub.id} className="min-w-0">
                    <p className="text-xs text-slate-500">@{sub.username}, {new Date(sub.submitted_at).toLocaleTimeString()}</p>
                    <pre className="mt-1 max-h-96 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-xs text-slate-100">{sub.source_code}</pre>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
