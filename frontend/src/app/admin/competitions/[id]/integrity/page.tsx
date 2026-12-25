"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Info } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  PageHeader,
} from "@/components/ui";
import { Dialog } from "@/components/dialog";
import { Input } from "@/components/form";
import { ApiError, integrityApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { IntegritySettings } from "@/types/competition";
import type { IntegrityEvent, ParticipantRisk, ReviewStatus, Severity } from "@/types/integrity";
import type { SubmissionDetail } from "@/types/submission";

const SEVERITY_BADGE: Record<Severity, "neutral" | "warning" | "danger"> = {
  LOW: "neutral",
  MEDIUM: "warning",
  HIGH: "danger",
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
      const summary = chars
        ? Object.entries(chars)
            .map(([k, v]) => `${v}× ${k}`)
            .join(", ")
        : "";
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
  const [compare, setCompare] = useState<
    [SubmissionDetail & { username: string }, SubmissionDetail & { username: string }] | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [s, p] = await Promise.all([
        integrityApi.getSettings(token, competitionId),
        integrityApi.summary(token, competitionId),
      ]);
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
      const updated = await integrityApi.review(
        token,
        ev.id,
        status,
        notes[ev.id] ?? ev.review_notes,
      );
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

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingState message="Loading integrity review..." />
      </div>
    );
  }
  if (!user || !isStaff) return null;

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
        className="mb-4"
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
      />
      {error && (
        <Alert variant="danger" className="mb-4">
          {error}
        </Alert>
      )}

      {settings && (
        <Card className="mb-6">
          <h2 className="type-card-title">Rules for this competition</h2>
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
            <label className="flex items-start gap-3 text-sm text-ink-secondary">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 rounded border-line-strong accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                checked={settings.require_fullscreen}
                onChange={(e) =>
                  saveSettings({ ...settings, require_fullscreen: e.target.checked })
                }
              />
              <span>
                <span className="font-medium text-ink">Require full screen</span>
                <span className="block type-body-sm">
                  The editor is covered until the participant returns to full screen.
                </span>
              </span>
            </label>
            <p className="type-body-sm">
              Always on: invisible characters (typical of text copied from AI chat tools) are
              refused with the exact position. The first detection is warning 1 of 2; the second
              bans the participant from this competition.
            </p>
            {saved && (
              <Alert variant="success" className="py-2">
                {saved}
              </Alert>
            )}
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <Card padding="none">
          <h2 className="border-b border-line px-5 py-3 type-card-title">
            Participants with signals
          </h2>
          {people === null ? (
            <LoadingState card={false} message="Loading participants..." className="py-8" />
          ) : people.length === 0 ? (
            <EmptyState title="No signals recorded yet" />
          ) : (
            <ul className="divide-y divide-line">
              {people.map((p) => (
                <li key={p.user_id}>
                  <button
                    type="button"
                    onClick={() => openPerson(p)}
                    aria-pressed={selected?.user_id === p.user_id}
                    className={`w-full px-5 py-3 text-left transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus ${
                      selected?.user_id === p.user_id ? "bg-brand-soft" : ""
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-ink">
                        @{p.username}
                      </span>
                      {p.flagged > 0 && <Badge variant="danger">flagged</Badge>}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      {p.high > 0 && <Badge variant="danger">{p.high} high</Badge>}
                      {p.medium > 0 && <Badge variant="warning">{p.medium} medium</Badge>}
                      {p.low > 0 && <Badge>{p.low} low</Badge>}
                      <span className="ml-auto text-ink-muted">{p.open} to review</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="min-w-0">
          {!selected ? (
            <div className="flex h-full min-h-48 items-center justify-center rounded-2xl border border-dashed border-line p-10">
              <EmptyState
                title="Select a participant"
                description="Choose a participant to see what was recorded."
              />
            </div>
          ) : (
            <Card>
              <h2 className="type-section-title">@{selected.username}</h2>
              <p className="type-body-sm">{selected.full_name}</p>
              {events.length === 0 ? (
                <EmptyState title="No events for this participant" className="py-6" />
              ) : (
                <ol className="mt-4 space-y-3">
                  {events.map((ev) => (
                    <li key={ev.id} className="rounded-xl border border-line p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={SEVERITY_BADGE[ev.severity]}>
                          {ev.severity.toLowerCase()}
                        </Badge>
                        <span className="text-sm font-medium text-ink">
                          {EVENT_COPY[ev.type] ?? ev.type}
                        </span>
                        <span className="text-xs text-ink-muted">{describe(ev)}</span>
                        <span className="ml-auto text-xs text-ink-muted">
                          {new Date(ev.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Input
                          aria-label="Review note"
                          placeholder="Note (optional)"
                          defaultValue={ev.review_notes}
                          containerClassName="min-w-0 flex-1"
                          onChange={(e) =>
                            setNotes((n) => ({ ...n, [ev.id]: e.target.value }))
                          }
                        />
                        {ev.type === "CODE_SIMILARITY" && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => showCompare(ev)}
                          >
                            Compare code
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant={ev.review_status === "DISMISSED" ? "primary" : "secondary"}
                          onClick={() => review(ev, "DISMISSED")}
                          aria-pressed={ev.review_status === "DISMISSED"}
                        >
                          Dismiss
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={ev.review_status === "FLAGGED" ? "danger" : "dangerSoft"}
                          onClick={() => review(ev, "FLAGGED")}
                          aria-pressed={ev.review_status === "FLAGGED"}
                        >
                          Flag
                        </Button>
                      </div>
                      {ev.reviewed_by && (
                        <p className="mt-1.5 text-xs text-ink-muted">
                          {ev.review_status.toLowerCase()} by @{ev.reviewed_by}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          )}
        </div>
      </div>

      <Dialog
        open={compare !== null}
        onClose={() => setCompare(null)}
        title="Side by side"
        description="Accepted code compared with another participant's submission."
        size="xl"
        footer={
          <Button type="button" variant="secondary" onClick={() => setCompare(null)}>
            Close
          </Button>
        }
      >
        {compare && (
          <div className="grid gap-3 md:grid-cols-2">
            {compare.map((sub) => (
              <div key={sub.id} className="min-w-0">
                <p className="text-xs text-ink-muted">
                  @{sub.username}, {new Date(sub.submitted_at).toLocaleTimeString()}
                </p>
                <pre className="mt-1 max-h-96 overflow-auto rounded-lg bg-surface-muted p-3 font-mono text-xs text-ink">
                  {sub.source_code}
                </pre>
              </div>
            ))}
          </div>
        )}
      </Dialog>
    </div>
  );
}
