export type CompetitionStatus = "DRAFT" | "PUBLISHED" | "LIVE" | "ENDED";
export type RegistrationStatus = "REGISTERED" | "IN_PROGRESS" | "COMPLETED";

export interface RegistrationPublic {
  id: string;
  competition_id: string;
  user_id: string;
  status: RegistrationStatus;
  started_at?: string | null;
  ends_at?: string | null;
  remaining_seconds?: number | null;
  current_problem_index: number;
  ai_warnings: number;
  is_banned: boolean;
  banned_at?: string | null;
  ban_reason: string;
  registered_at: string;
}

export interface RegistrationAdminItem extends RegistrationPublic {
  username: string;
  full_name: string;
  email: string;
  university: string;
  class_name: string;
}

export interface CompetitionPublic {
  id: string;
  title: string;
  slug: string;
  description: string;
  rules: string;
  start_time: string;
  duration_minutes: number;
  problem_duration_seconds: number;
  status: CompetitionStatus;
  is_published: boolean;
  registration_count: number;
  my_registration?: RegistrationPublic | null;
  integrity?: IntegritySettings;
  created_at: string;
  updated_at: string;
}

export interface CompetitionCreatePayload {
  title: string;
  slug: string;
  description: string;
  rules: string;
  start_time: string;
  duration_minutes: number;
  problem_duration_seconds: number;
}

export interface CompetitionUpdatePayload {
  title?: string;
  description?: string;
  rules?: string;
  start_time?: string;
  duration_minutes?: number;
  problem_duration_seconds?: number;
}

export interface IntegritySettings {
  block_external_paste: boolean;
  require_fullscreen: boolean;
}
