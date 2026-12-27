import type { CompetitionPublic, CompetitionStatus, RegistrationPublic } from "@/types/competition";

export type CompetitionBadgeTone = "neutral" | "brand" | "success" | "warning" | "danger";

export const COMPETITION_STATUS_DISPLAY: Record<
  CompetitionStatus,
  { label: string; tone: CompetitionBadgeTone; summary: string }
> = {
  DRAFT: { label: "Draft", tone: "neutral", summary: "Not published" },
  PUBLISHED: { label: "Upcoming", tone: "brand", summary: "Scheduled" },
  LIVE: { label: "Live now", tone: "success", summary: "In progress" },
  ENDED: { label: "Ended", tone: "neutral", summary: "Finished" },
};

/** The backend accepts registrations for upcoming (PUBLISHED) and live contests, never ended ones. */
export function isRegistrationOpen(competition: CompetitionPublic): boolean {
  return competition.status === "PUBLISHED" || competition.status === "LIVE";
}

export function registrationBadge(
  registration: RegistrationPublic | null | undefined,
): { label: string; tone: CompetitionBadgeTone } {
  if (!registration) return { label: "Not registered", tone: "neutral" };
  if (registration.is_banned) return { label: "Banned", tone: "danger" };
  if (registration.status === "IN_PROGRESS") return { label: "Session in progress", tone: "brand" };
  if (registration.status === "COMPLETED") return { label: "Session completed", tone: "success" };
  return { label: "Registered", tone: "success" };
}

export function formatCompetitionDateTime(iso: string | null | undefined): string {
  if (!iso) return "Not available";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not available";
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function formatCompetitionDate(iso: string | null | undefined): string {
  if (!iso) return "Not available";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not available";
  return date.toLocaleDateString(undefined, { dateStyle: "medium" });
}

export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  return `${safe} min`;
}

export function formatProblemWindow(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins > 0 && secs > 0) return `${mins} min ${secs} sec`;
  if (mins > 0) return `${mins} min`;
  return `${secs} sec`;
}
