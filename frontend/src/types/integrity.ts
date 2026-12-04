export type Severity = "LOW" | "MEDIUM" | "HIGH";
export type ReviewStatus = "OPEN" | "DISMISSED" | "FLAGGED";

export interface IntegrityEvent {
  id: string;
  competition_id: string;
  user_id: string;
  username: string;
  problem_id?: string | null;
  type: string;
  severity: Severity;
  source: "client" | "server";
  details: Record<string, unknown>;
  review_status: ReviewStatus;
  review_notes: string;
  reviewed_by?: string | null;
  created_at: string;
}

export interface ParticipantRisk {
  user_id: string;
  username: string;
  full_name: string;
  high: number;
  medium: number;
  low: number;
  open: number;
  flagged: number;
  counts: Record<string, number>;
  last_event_at?: string | null;
}
