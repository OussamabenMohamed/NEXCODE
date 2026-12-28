"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Info,
  RefreshCw,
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
} from "@/components/ui";
import { Dialog } from "@/components/dialog";
import { Input, Textarea } from "@/components/form";
import { AdminBreadcrumbs } from "@/components/admin-chrome";
import { ApiError, integrityApi } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAuth } from "@/lib/auth-context";
import { formatCompetitionDateTime } from "@/lib/competition-display";
import type { IntegritySettings } from "@/types/competition";
import type { IntegrityEvent, ParticipantRisk, ReviewStatus, Severity } from "@/types/integrity";
import type { SubmissionDetail } from "@/types/submission";

const SEVERITY_BADGE: Record<Severity, { label: string; variant: "neutral" | "warning" | "danger" }> = {
  LOW: { label: "Low", variant: "neutral" },
  MEDIUM: { label: "Medium", variant: "warning" },
  HIGH: { label: "High", variant: "danger" },
};

const REVIEW_STATUS_DISPLAY: Record<
  ReviewStatus,
  { label: string; variant: "warning" | "neutral" | "danger" }
> = {
  OPEN: { label: "Open — awaiting review", variant: "warning" },
  DISMISSED: { label: "Dismissed", variant: "neutral" },
  FLAGGED: { label: "Flagged", variant: "danger" },
};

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

const SOURCE_DISPLAY: Record<string, { label: string; description: string }> = {
  client: {
    label: "Browser signal",
    description: "Reported by the participant's browser and stored with a server timestamp.",
  },
  server: {
    label: "Server detection",
    description: "Recorded automatically by the server during the competition.",
  },
};

type ComparePair = [
  SubmissionDetail & { username: string },
  SubmissionDetail & { username: string },
];

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function formatDurationMs(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.round(seconds % 60);
  return remainder > 0 ? `${minutes} min ${remainder} s` : `${minutes} min`;
}

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "Not available";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not available";
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" });
}

function eventCharacterSummary(details: Record<string, unknown>): string {
  const chars = details.characters;
  if (!chars || typeof chars !== "object") return "";
  return Object.entries(chars as Record<string, unknown>)
    .map(([name, count]) => {
      const numeric = asNumber(count);
      return `${numeric ?? count}× ${name}`;
    })
    .join(", ");
}

function describeEvent(ev: IntegrityEvent): string {
  const d = ev.details;
  switch (ev.type) {
    case "TAB_HIDDEN": {
      const duration = asNumber(d.duration_ms);
      return duration != null
        ? `Away from the tab for ${formatDurationMs(duration)}.`
        : "Switched away from the tab while the session was active.";
    }
    case "WINDOW_BLUR":
      return "The window lost focus while the session was active.";
    case "FULLSCREEN_EXIT":
      return "The participant left full screen.";
    case "EXTERNAL_PASTE":
    case "EXTERNAL_PASTE_BLOCKED": {
      const chars = asNumber(d.chars);
      const copied = chars != null ? `${chars} character${chars === 1 ? "" : "s"}` : null;
      if (ev.type === "EXTERNAL_PASTE_BLOCKED") {
        return copied
          ? `Blocked a paste of ${copied} from outside the editor.`
          : "Blocked a paste from outside the editor.";
      }
      return copied
        ? `Pasted ${copied} from outside the editor.`
        : "Pasted from outside the editor.";
    }
    case "CODE_SIMILARITY": {
      const similarity = asNumber(d.similarity);
      const partner = typeof d.similar_to === "string" ? `@${d.similar_to}` : "another participant";
      return similarity != null
        ? `${Math.round(similarity * 100)}% similar to accepted code from ${partner}.`
        : `Accepted code is similar to accepted code from ${partner}.`;
    }
    case "FAST_SOLVE": {
      const bytes = asNumber(d.bytes);
      const seconds = asNumber(d.seconds);
      const parts = [
        bytes != null ? `${bytes} bytes` : null,
        seconds != null ? `accepted in ${seconds} s` : null,
      ].filter(Boolean);
      return parts.length > 0
        ? `${parts.join(" ")}.`
        : "Long solution accepted unusually fast.";
    }
    case "LARGE_REWRITE": {
      const similarity = asNumber(d.similarity_to_previous);
      return similarity != null
        ? `Similarity to previous attempt: ${Math.round(similarity * 100)}%.`
        : "Code was replaced wholesale after failed attempts.";
    }
    case "BURST_SUBMIT": {
      const count = asNumber(d.submissions_last_minute);
      return count != null
        ? `${count} submissions within one minute.`
        : "Many submissions within one minute.";
    }
    case "MULTI_ACCOUNT": {
      const partner =
        typeof d.shared_browser_with === "string" ? d.shared_browser_with : "another account";
      return `Same browser used by @${partner}.`;
    }
    case "AI_WATERMARK": {
      const characterSummary = eventCharacterSummary(d);
      const warning = asNumber(d.warning_count);
      const limit = asNumber(d.warning_limit) ?? 2;
      const banned = Boolean(d.banned);
      const pieces = [
        characterSummary || "Invisible characters found in submitted code.",
        warning != null ? `warning ${warning} of ${limit}` : null,
        banned ? "participant banned from this competition" : null,
      ].filter(Boolean);
      return pieces.join(" — ") + ".";
    }
    default:
      return Object.keys(d).length > 0
        ? `${Object.keys(d).length} detail field${Object.keys(d).length === 1 ? "" : "s"} recorded.`
        : "No additional details recorded.";
  }
}

function watermarkFirstCharacter(ev: IntegrityEvent): string | null {
  const first = ev.details.first;
  if (!first || typeof first !== "object") return null;
  const record = first as Record<string, unknown>;
  const name = typeof record.name === "string" ? record.name : null;
  const code = typeof record.code === "string" ? record.code : null;
  const line = asNumber(record.line);
  const column = asNumber(record.column);
  if (!name && !code) return null;
  const label = [name, code ? `(${code})` : null].filter(Boolean).join(" ");
  const position =
    line != null && column != null ? ` at line ${line}, column ${column}` : "";
  return `${label}${position}`;
}

function reviewSummary(ev: IntegrityEvent): string {
  if (ev.review_status === "OPEN") {
    return ev.reviewed_by ? `Last reviewed by @${ev.reviewed_by} — still open` : "No human review yet";
  }
  return ev.reviewed_by
    ? `${ev.review_status === "DISMISSED" ? "Dismissed" : "Flagged"} by @${ev.reviewed_by}`
    : `${ev.review_status === "DISMISSED" ? "Dismissed" : "Flagged"} (reviewer not recorded)`;
}

export default function IntegrityReviewPage() {
  const { id: competitionId } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, token, loading } = useAuth();
  const isStaff = user?.role === "ADMIN" || user?.role === "ORGANIZER";

  const [settings, setSettings] = useState<IntegritySettings | null>(null);
  const [people, setPeople] = useState<ParticipantRisk[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [peopleQuery, setPeopleQuery] = useState("");
  const [selected, setSelected] = useState<ParticipantRisk | null>(null);
  const [events, setEvents] = useState<IntegrityEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [reviewing, setReviewing] = useState<{ id: string; status: ReviewStatus } | null>(null);
  const [actionError, setActionError] = useState<{ eventId: string; message: string } | null>(null);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);

  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsSaved, setSettingsSaved] = useState<string | null>(null);

  const [compareOpen, setCompareOpen] = useState(false);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [compareData, setCompareData] = useState<ComparePair | null>(null);
  const [compareEvent, setCompareEvent] = useState<IntegrityEvent | null>(null);

  const loadSeq = useRef(0);
  const eventsSeq = useRef(0);
  const compareSeq = useRef(0);
  const settingsSavedTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (settingsSavedTimer.current !== null) window.clearTimeout(settingsSavedTimer.current);
    },
    [],
  );

  const load = useCallback(
    async (silent = false) => {
      if (!token) return;
      const seq = ++loadSeq.current;
      if (silent) setRefreshing(true);
      setLoadError(null);
      try {
        const [s, p] = await Promise.all([
          integrityApi.getSettings(token, competitionId),
          integrityApi.summary(token, competitionId),
        ]);
        if (seq !== loadSeq.current) return;
        setSettings(s);
        setPeople(p.items);
        setLoaded(true);
        setSelected((prev) =>
          prev ? (p.items.find((item) => item.user_id === prev.user_id) ?? null) : null,
        );
      } catch (err) {
        if (seq !== loadSeq.current) return;
        setLoadError(err instanceof ApiError ? err.message : "Could not load integrity data.");
      } finally {
        if (seq === loadSeq.current) {
          setInitialLoading(false);
          setRefreshing(false);
        }
      }
    },
    [token, competitionId],
  );

  useEffect(() => {
    if (!loading && (!user || !isStaff)) router.replace(user ? "/dashboard" : "/login");
  }, [loading, user, isStaff, router]);

  useEffect(() => {
    if (token && isStaff) void load();
  }, [token, isStaff, load]);

  const openPerson = async (person: ParticipantRisk) => {
    if (!token) return;
    const seq = ++eventsSeq.current;
    setSelected(person);
    setEvents([]);
    setEventsError(null);
    setEventsLoading(true);
    setNotes({});
    setActionError(null);
    setReviewNotice(null);
    setCompareOpen(false);
    try {
      const res = await integrityApi.events(token, competitionId, person.user_id);
      if (seq !== eventsSeq.current) return;
      setEvents(res.items);
    } catch (err) {
      if (seq !== eventsSeq.current) return;
      setEventsError(err instanceof ApiError ? err.message : "Could not load events for this participant.");
    } finally {
      if (seq === eventsSeq.current) setEventsLoading(false);
    }
  };

  const reloadEvents = async () => {
    if (!selected) return;
    await openPerson(selected);
  };

  const review = async (ev: IntegrityEvent, status: ReviewStatus) => {
    if (!token || reviewing) return;
    setReviewing({ id: ev.id, status });
    setActionError(null);
    setReviewNotice(null);
    const note = notes[ev.id] ?? ev.review_notes;
    try {
      const updated = await integrityApi.review(token, ev.id, status, note);
      setEvents((list) => list.map((item) => (item.id === ev.id ? updated : item)));
      setNotes((prev) => {
        if (!(ev.id in prev)) return prev;
        const next = { ...prev };
        delete next[ev.id];
        return next;
      });
      setReviewNotice(
        status === "DISMISSED"
          ? "Event dismissed. Review note saved."
          : "Event flagged for follow-up. Review note saved.",
      );
      try {
        const summary = await integrityApi.summary(token, competitionId);
        setPeople(summary.items);
        setSelected((prev) =>
          prev ? (summary.items.find((item) => item.user_id === prev.user_id) ?? prev) : prev,
        );
      } catch (err) {
        setLoadError(
          err instanceof ApiError
            ? `Review saved, but the participant summary could not be refreshed: ${err.message}`
            : "Review saved, but the participant summary could not be refreshed.",
        );
      }
    } catch (err) {
      setActionError({
        eventId: ev.id,
        message: err instanceof ApiError ? err.message : "Could not save the review.",
      });
    } finally {
      setReviewing(null);
    }
  };

  const showCompare = async (ev: IntegrityEvent) => {
    if (!token) return;
    const seq = ++compareSeq.current;
    setCompareEvent(ev);
    setCompareOpen(true);
    setCompareData(null);
    setCompareError(null);
    setCompareLoading(true);
    const d = ev.details as { submission_id?: string; other_submission_id?: string };
    if (!d.submission_id || !d.other_submission_id) {
      setCompareError("This event does not include both submission references.");
      setCompareLoading(false);
      return;
    }
    try {
      const [a, b] = await Promise.all([
        integrityApi.submission(token, competitionId, d.submission_id),
        integrityApi.submission(token, competitionId, d.other_submission_id),
      ]);
      if (seq !== compareSeq.current) return;
      setCompareData([a, b]);
    } catch (err) {
      if (seq !== compareSeq.current) return;
      setCompareError(
        err instanceof ApiError ? err.message : "Could not load the submissions to compare.",
      );
    } finally {
      if (seq === compareSeq.current) setCompareLoading(false);
    }
  };

  const closeCompare = () => {
    compareSeq.current += 1;
    setCompareOpen(false);
    setCompareLoading(false);
    setCompareError(null);
  };

  const saveSettings = async (next: IntegritySettings) => {
    if (!token || !settings || savingSettings) return;
    const previous = settings;
    setSettings(next);
    setSavingSettings(true);
    setSettingsError(null);
    setSettingsSaved(null);
    if (settingsSavedTimer.current !== null) {
      window.clearTimeout(settingsSavedTimer.current);
      settingsSavedTimer.current = null;
    }
    try {
      const saved = await integrityApi.saveSettings(token, competitionId, next);
      setSettings(saved);
      setSettingsSaved("Settings saved.");
      settingsSavedTimer.current = window.setTimeout(() => {
        setSettingsSaved(null);
        settingsSavedTimer.current = null;
      }, 2500);
    } catch (err) {
      setSettings(previous);
      setSettingsError(err instanceof ApiError ? err.message : "Could not save settings.");
    } finally {
      setSavingSettings(false);
    }
  };

  const filteredPeople = useMemo(() => {
    const query = peopleQuery.trim().toLowerCase();
    if (!query) return people;
    return people.filter((person) =>
      [person.username, person.full_name].some((value) =>
        (value ?? "").toLowerCase().includes(query),
      ),
    );
  }, [people, peopleQuery]);

  const aiEvents = useMemo(
    () =>
      [...events]
        .filter((ev) => ev.type === "AI_WATERMARK")
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()),
    [events],
  );

  const selectedAiWarningCount = selected?.counts?.AI_WATERMARK ?? 0;
  const selectedFlaggedAi = aiEvents.some((ev) => Boolean((ev.details as { banned?: unknown }).banned));
  const selectedAiBanned = selectedAiWarningCount >= 2 || selectedFlaggedAi;

  if (loading || !user || !isStaff) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingState message={loading ? "Checking permissions..." : "Redirecting..."} />
      </div>
    );
  }

  const filteredEmpty = filteredPeople.length === 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <AdminBreadcrumbs
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Competitions", href: "/admin/competitions" },
          { label: "Integrity review" },
        ]}
      />
      <PageHeader
        className="mb-6"
        title="Integrity review"
        description={
          <span className="flex max-w-3xl items-start gap-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              These are signals, not proof. Shared rooms, slow laptops and simple problems all
              create false alarms. AI watermark detections follow a two-strike policy (warning,
              then ban); everything else here is advisory and you decide what to do after talking
              to the participant.
            </span>
          </span>
        }
        actions={
          <Button
            type="button"
            variant="secondary"
            loading={refreshing}
            disabled={initialLoading || refreshing || savingSettings}
            onClick={() => void load(true)}
          >
            {!refreshing && <RefreshCw className="h-4 w-4" aria-hidden="true" />}
            Refresh
          </Button>
        }
      />

      <Link
        href="/admin/competitions"
        className="mb-4 inline-flex items-center gap-1.5 rounded-sm text-xs font-semibold text-brand-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to competitions
      </Link>

      {loadError && loaded && (
        <Alert variant="danger" className="mb-4" title="Could not refresh integrity data">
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

      {initialLoading && !loaded ? (
        <LoadingState message="Loading integrity review..." />
      ) : !loaded && loadError ? (
        <Card>
          <EmptyState
            icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />}
            title="Could not load integrity data"
            description={loadError}
            action={
              <Button
                type="button"
                variant="secondary"
                loading={initialLoading}
                onClick={() => void load()}
              >
                Retry
              </Button>
            }
          />
        </Card>
      ) : settings ? (
        <>
          <Card className="mb-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h2 className="type-card-title">Rules for this competition</h2>
            </div>
            <div className="mt-3 space-y-3">
              <div className="type-body">
                <p className="font-medium text-ink">
                  Copy and paste is always disabled for participants
                </p>
                <p className="mt-1 type-body-sm">
                  The contest editor blocks copy, cut, paste, drag-and-drop, and the context menu.
                  Organizers and administrators keep clipboard access while testing.
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                <label
                  htmlFor="integrity-require-fullscreen"
                  className="flex items-start gap-3 text-sm text-ink-secondary"
                >
                  <input
                    id="integrity-require-fullscreen"
                    type="checkbox"
                    disabled={savingSettings}
                    className="mt-1 h-4 w-4 rounded border-line-strong accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-60"
                    checked={settings.require_fullscreen}
                    aria-describedby="integrity-require-fullscreen-hint"
                    onChange={(e) =>
                      void saveSettings({ ...settings, require_fullscreen: e.target.checked })
                    }
                  />
                  <span>
                    <span className="font-medium text-ink">Require full screen</span>
                    <span id="integrity-require-fullscreen-hint" className="block type-body-sm">
                      The editor is covered until the participant returns to full screen.
                    </span>
                  </span>
                </label>
                {savingSettings && (
                  <p className="mt-2 pl-7 text-xs text-ink-muted" role="status">
                    Saving settings...
                  </p>
                )}
              </div>
              <p className="type-body-sm">
                Always on: invisible characters (typical of text copied from AI chat tools) are
                refused with the exact position. The first detection is warning 1 of 2; the second
                bans the participant from this competition.
              </p>
              {settingsError && (
                <Alert variant="danger" title="Could not save settings">
                  {settingsError}
                </Alert>
              )}
              {settingsSaved && (
                <Alert variant="success" className="py-2">
                  {settingsSaved}
                </Alert>
              )}
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
            <Card padding="none" className="min-w-0">
              <div className="border-b border-line px-5 py-4">
                <h2 className="type-card-title">Participants with signals</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {people.length} participant{people.length === 1 ? "" : "s"} with recorded
                  events. Sorted by flags and severity.
                </p>
                <Input
                  id="integrity-participant-search"
                  type="search"
                  label="Filter participants"
                  placeholder="Username or full name"
                  value={peopleQuery}
                  onChange={(e) => setPeopleQuery(e.target.value)}
                  containerClassName="mt-3"
                />
                <p className="mt-2 text-xs text-ink-muted" aria-live="polite">
                  Showing {filteredPeople.length} of {people.length}
                </p>
              </div>
              {people.length === 0 ? (
                <EmptyState
                  icon={<Users className="h-5 w-5" aria-hidden="true" />}
                  title="No signals recorded yet"
                  description="Integrity signals will appear here when they are recorded during the competition."
                  className="py-8"
                />
              ) : filteredEmpty ? (
                <EmptyState
                  icon={<Users className="h-5 w-5" aria-hidden="true" />}
                  title="No matching participants"
                  description="Try a different username or full name."
                  action={
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setPeopleQuery("")}
                    >
                      Clear filter
                    </Button>
                  }
                  className="py-8"
                />
              ) : (
                <ul className="divide-y divide-line">
                  {filteredPeople.map((p) => {
                    const active = selected?.user_id === p.user_id;
                    return (
                      <li key={p.user_id}>
                        <button
                          type="button"
                          onClick={() => void openPerson(p)}
                          aria-pressed={active}
                          disabled={reviewing !== null}
                          className={cn(
                            "w-full px-5 py-3 text-left transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus disabled:cursor-wait disabled:opacity-70",
                            active && "bg-brand-soft/70",
                          )}
                        >
                          <span className="flex items-start justify-between gap-2">
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-semibold text-ink">
                                @{p.username}
                              </span>
                              {p.full_name && (
                                <span className="block truncate text-xs text-ink-muted">
                                  {p.full_name}
                                </span>
                              )}
                            </span>
                            {p.flagged > 0 && (
                              <Badge variant="danger">flagged</Badge>
                            )}
                          </span>
                          <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                            {p.high > 0 && <Badge variant="danger">{p.high} high</Badge>}
                            {p.medium > 0 && <Badge variant="warning">{p.medium} medium</Badge>}
                            {p.low > 0 && <Badge variant="neutral">{p.low} low</Badge>}
                            {p.high + p.medium + p.low === 0 && (
                              <span className="text-ink-muted">No active severity signals</span>
                            )}
                            <span className="ml-auto whitespace-nowrap text-ink-muted">
                              {p.open} open to review
                            </span>
                          </span>
                          <span className="mt-1 block text-[11px] text-ink-muted">
                            Last signal {formatCompetitionDateTime(p.last_event_at)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <div className="min-w-0">
              {!selected ? (
                <div className="flex h-full min-h-64 items-center justify-center rounded-2xl border border-dashed border-line p-10">
                  <EmptyState
                    icon={<Users className="h-5 w-5" aria-hidden="true" />}
                    title="Select a participant"
                    description="Choose a participant to see what was recorded and review each signal."
                  />
                </div>
              ) : (
                <Card padding="none" className="min-w-0">
                  <div className="border-b border-line px-5 py-4 sm:px-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="type-section-title break-words">@{selected.username}</h2>
                        <p className="type-body-sm">{selected.full_name}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {selected.flagged > 0 && (
                          <Badge variant="danger" dot>
                            {selected.flagged} flagged
                          </Badge>
                        )}
                        <Badge variant={selected.open > 0 ? "warning" : "neutral"}>
                          {selected.open} open
                        </Badge>
                      </div>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div>
                        <dt className="type-label">High signals</dt>
                        <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-danger-fg">
                          {selected.high}
                        </dd>
                      </div>
                      <div>
                        <dt className="type-label">Medium signals</dt>
                        <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-warning-fg">
                          {selected.medium}
                        </dd>
                      </div>
                      <div>
                        <dt className="type-label">Low signals</dt>
                        <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-ink-secondary">
                          {selected.low}
                        </dd>
                      </div>
                      <div>
                        <dt className="type-label">Last signal</dt>
                        <dd className="mt-0.5 text-xs text-ink-secondary">
                          {formatCompetitionDateTime(selected.last_event_at)}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="space-y-5 px-5 py-5 sm:px-6">
                    <section
                      aria-labelledby="watermark-history-heading"
                      className="rounded-xl border border-line bg-surface-muted/40 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 id="watermark-history-heading" className="type-card-title">
                            AI watermark warning history
                          </h3>
                          <p className="mt-0.5 type-body-sm">
                            Automatic two-strike policy: the first detection is warning 1 of 2 and
                            refuses the submission; the second detection bans the participant from
                            this competition.
                          </p>
                        </div>
                        <Badge variant={selectedAiBanned ? "danger" : selectedAiWarningCount > 0 ? "warning" : "neutral"}>
                          {selectedAiBanned
                            ? "2 of 2 — banned"
                            : selectedAiWarningCount > 0
                              ? "1 of 2 — warned"
                              : "0 of 2 — no detections"}
                        </Badge>
                      </div>
                      {eventsLoading ? (
                        <div className="mt-3 space-y-1.5" role="status" aria-label="Loading warning history">
                          <Skeleton className="h-4 w-56" />
                          <Skeleton className="h-4 w-40" />
                        </div>
                      ) : eventsError ? (
                        <p className="mt-2 type-body-sm">
                          Warning history timestamps are unavailable until the events load.
                        </p>
                      ) : aiEvents.length > 0 ? (
                        <ol className="mt-3 space-y-2">
                          {aiEvents.map((ev) => {
                            const d = ev.details as Record<string, unknown>;
                            const warning = asNumber(d.warning_count);
                            const limit = asNumber(d.warning_limit) ?? 2;
                            const banned = Boolean(d.banned);
                            const firstChar = watermarkFirstCharacter(ev);
                            return (
                              <li
                                key={ev.id}
                                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-ink">
                                    {warning != null
                                      ? `Warning ${warning} of ${limit}`
                                      : "AI watermark detection"}
                                    {banned && (
                                      <span className="ml-1.5 text-danger-fg">
                                        — banned from competition
                                      </span>
                                    )}
                                  </p>
                                  <p className="mt-0.5 text-ink-secondary">
                                    {eventCharacterSummary(d) || "Invisible characters detected"}
                                    {firstChar ? ` · first: ${firstChar}` : ""}
                                  </p>
                                </div>
                                <time
                                  dateTime={ev.created_at}
                                  className="shrink-0 whitespace-nowrap text-ink-muted"
                                >
                                  {formatTimestamp(ev.created_at)}
                                </time>
                              </li>
                            );
                          })}
                        </ol>
                      ) : (
                        <p className="mt-2 type-body-sm">
                          No AI watermark events recorded for this participant.
                          {selectedAiWarningCount > 0 &&
                            ` (${selectedAiWarningCount} detection${selectedAiWarningCount === 1 ? "" : "s"} in the summary.)`}
                        </p>
                      )}
                    </section>

                    <section aria-labelledby="recorded-signals-heading">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h2 id="recorded-signals-heading" className="type-card-title">
                            Recorded signals
                          </h2>
                          <p className="mt-0.5 type-body-sm">
                            Newest first. Review each signal and add a note before dismissing or
                            flagging it.
                          </p>
                        </div>
                        {!eventsLoading && !eventsError && (
                          <Badge variant="neutral">
                            {events.length} event{events.length === 1 ? "" : "s"}
                          </Badge>
                        )}
                      </div>

                      {reviewNotice && (
                        <Alert variant="success" className="mt-3 py-2">
                          {reviewNotice}
                        </Alert>
                      )}

                      {eventsLoading ? (
                        <div
                          role="status"
                          aria-label="Loading participant events"
                          className="mt-3 space-y-3"
                        >
                          {Array.from({ length: 3 }).map((_, index) => (
                            <div
                              key={index}
                              aria-hidden="true"
                              className="rounded-xl border border-line p-4"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <Skeleton className="h-5 w-16" rounded="rounded-full" />
                                <Skeleton className="h-5 w-24" rounded="rounded-full" />
                                <Skeleton className="h-4 w-48" />
                              </div>
                              <Skeleton className="mt-3 h-4 w-3/4" />
                              <Skeleton className="mt-4 h-9 w-full" />
                              <div className="mt-2 flex gap-2">
                                <Skeleton className="h-8 w-20" />
                                <Skeleton className="h-8 w-20" />
                              </div>
                            </div>
                          ))}
                          <span className="sr-only">Loading participant events...</span>
                        </div>
                      ) : eventsError ? (
                        <Alert variant="danger" className="mt-3" title="Could not load events">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <span>{eventsError}</span>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              loading={eventsLoading}
                              onClick={() => void reloadEvents()}
                            >
                              Retry
                            </Button>
                          </div>
                        </Alert>
                      ) : events.length === 0 ? (
                        <EmptyState
                          icon={<Info className="h-5 w-5" aria-hidden="true" />}
                          title="No events for this participant"
                          description="No integrity signals were recorded for this account."
                          className="py-6"
                        />
                      ) : (
                        <ol className="mt-3 space-y-3">
                          {events.map((ev) => {
                            const source = SOURCE_DISPLAY[ev.source] ?? {
                              label: ev.source,
                              description: "Recorded integrity signal.",
                            };
                            const eventLabel = EVENT_COPY[ev.type] ?? ev.type;
                            const statusDisplay = REVIEW_STATUS_DISPLAY[ev.review_status];
                            const firstChar = ev.type === "AI_WATERMARK" ? watermarkFirstCharacter(ev) : null;
                            const savingThis = reviewing?.id === ev.id;
                            const dismissSaving = savingThis && reviewing?.status === "DISMISSED";
                            const flagSaving = savingThis && reviewing?.status === "FLAGGED";
                            return (
                              <li
                                key={ev.id}
                                className={cn(
                                  "rounded-xl border p-4",
                                  ev.review_status === "FLAGGED"
                                    ? "border-danger-border bg-danger-soft/10"
                                    : ev.review_status === "OPEN"
                                      ? "border-line bg-surface"
                                      : "border-line bg-surface-muted/30",
                                )}
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                    <Badge variant={SEVERITY_BADGE[ev.severity].variant}>
                                      {SEVERITY_BADGE[ev.severity].label} severity
                                    </Badge>
                                    <span className="text-sm font-semibold text-ink">
                                      {eventLabel}
                                    </span>
                                  </div>
                                  <time
                                    dateTime={ev.created_at}
                                    title={ev.created_at}
                                    className="shrink-0 text-xs text-ink-muted"
                                  >
                                    {formatTimestamp(ev.created_at)}
                                  </time>
                                </div>

                                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                  <Badge variant={ev.source === "client" ? "neutral" : "brand"}>
                                    {source.label}
                                  </Badge>
                                  <span className="text-xs text-ink-muted">{source.description}</span>
                                </div>

                                <div
                                  className="mt-2 flex flex-wrap items-center gap-1.5"
                                  title="Human review status is separate from automatic detection."
                                >
                                  <Badge variant={statusDisplay.variant} dot={ev.review_status !== "OPEN"}>
                                    {statusDisplay.label}
                                  </Badge>
                                  <span className="text-xs text-ink-muted">{reviewSummary(ev)}</span>
                                </div>

                                <p className="mt-2 break-words text-sm text-ink-secondary">
                                  {describeEvent(ev)}
                                </p>
                                {firstChar && (
                                  <p className="mt-1 break-words text-xs text-ink-muted">
                                    First invisible character: {firstChar}.
                                  </p>
                                )}

                                <div className="mt-3 space-y-2 border-t border-line pt-3">
                                  <Textarea
                                    aria-label={`Review note for ${eventLabel} recorded ${formatTimestamp(ev.created_at)}`}
                                    placeholder="Review note (optional)"
                                    rows={2}
                                    maxLength={2000}
                                    value={notes[ev.id] ?? ev.review_notes}
                                    disabled={reviewing !== null}
                                    containerClassName="min-w-0"
                                    onChange={(e) =>
                                      setNotes((n) => ({ ...n, [ev.id]: e.target.value }))
                                    }
                                  />
                                  <div className="flex flex-wrap items-center gap-2">
                                    {ev.type === "CODE_SIMILARITY" && (
                                      <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        disabled={reviewing !== null}
                                        onClick={() => void showCompare(ev)}
                                      >
                                        Compare code
                                      </Button>
                                    )}
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant={ev.review_status === "DISMISSED" ? "primary" : "secondary"}
                                      onClick={() => void review(ev, "DISMISSED")}
                                      aria-pressed={ev.review_status === "DISMISSED"}
                                      loading={dismissSaving}
                                      disabled={reviewing !== null}
                                    >
                                      Dismiss
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant={ev.review_status === "FLAGGED" ? "danger" : "dangerSoft"}
                                      onClick={() => void review(ev, "FLAGGED")}
                                      aria-pressed={ev.review_status === "FLAGGED"}
                                      loading={flagSaving}
                                      disabled={reviewing !== null}
                                    >
                                      Flag
                                    </Button>
                                  </div>
                                </div>

                                {actionError?.eventId === ev.id && (
                                  <Alert variant="danger" role="alert" className="mt-3 py-2">
                                    {actionError.message}
                                  </Alert>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </section>
                  </div>
                </Card>
              )}
            </div>
          </div>
        </>
      ) : null}

      <Dialog
        open={compareOpen}
        onClose={closeCompare}
        title="Side by side"
        description="Accepted code compared with another participant's submission."
        size="xl"
        footer={
          <Button type="button" variant="secondary" onClick={closeCompare}>
            Close
          </Button>
        }
      >
        {compareLoading ? (
          <LoadingState card={false} message="Loading submissions..." className="py-8" />
        ) : compareError ? (
          <Alert variant="danger" title="Could not load code comparison">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>{compareError}</span>
              {compareEvent && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={compareLoading}
                  onClick={() => void showCompare(compareEvent)}
                >
                  Retry
                </Button>
              )}
            </div>
          </Alert>
        ) : compareData ? (
          <div className="grid gap-3 md:grid-cols-2">
            {compareData.map((sub) => (
              <div key={sub.id} className="min-w-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-ink">@{sub.username}</p>
                  <p className="text-xs text-ink-muted">
                    {formatTimestamp(sub.submitted_at)} · {sub.status}
                  </p>
                </div>
                <pre
                  tabIndex={0}
                  aria-label={`Source code submitted by @${sub.username}`}
                  className="mt-1 max-h-96 overflow-auto rounded-lg border border-line bg-surface-muted p-3 font-mono text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  {sub.source_code}
                </pre>
              </div>
            ))}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
