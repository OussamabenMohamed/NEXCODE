import type { LanguageId } from "@/lib/languages";

export type SubmissionStatus =
  | "PENDING"
  | "JUDGING"
  | "ACCEPTED"
  | "WRONG ANSWER"
  | "TIME LIMIT EXCEEDED"
  | "MEMORY LIMIT EXCEEDED"
  | "RUNTIME ERROR"
  | "COMPILATION ERROR"
  | "SYSTEM ERROR";

export interface SubmissionPublic {
  id: string;
  competition_id: string;
  problem_id: string;
  problem_position: number;
  language: LanguageId;
  status: SubmissionStatus;
  passed_tests: number;
  total_tests: number;
  time_ms?: number | null;
  memory_kb?: number | null;
  message: string;
  compile_output: string;
  points_awarded: number;
  submitted_at: string;
  judged_at?: string | null;
}

export interface SubmissionDetail extends SubmissionPublic {
  source_code: string;
}

export const IN_FLIGHT: SubmissionStatus[] = ["PENDING", "JUDGING"];
