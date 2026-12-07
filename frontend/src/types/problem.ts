export type Difficulty = "EASY" | "MEDIUM" | "HARD";
export type ProgressStatus = "UNLOCKED" | "SOLVED" | "EXPIRED";
export type WorkspaceState = "NOT_STARTED" | "ACTIVE" | "FINISHED_ALL" | "TIME_UP" | "CONTEST_ENDED";

export interface SampleTest {
  input: string;
  expected_output: string;
  explanation?: string;
}

export interface HiddenTest {
  input: string;
  expected_output: string;
}

export interface ProblemFields {
  title: string;
  difficulty: Difficulty;
  statement: string;
  input_format: string;
  output_format: string;
  constraints: string;
  sample_tests: SampleTest[];
  hidden_tests: HiddenTest[];
  time_limit_ms: number;
  memory_limit_kb: number;
  max_points: number;
  is_published: boolean;
}

export interface ProblemAdmin extends ProblemFields {
  id: string;
  competition_id: string;
  order_index: number;
  library_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProblemLibraryItem {
  id: string;
  title: string;
  difficulty: Difficulty;
  topic: string;
  summary: string;
  already_added: boolean;
}

export interface ProblemParticipantView {
  id: string;
  position: number;
  title: string;
  difficulty: Difficulty;
  statement: string;
  input_format: string;
  output_format: string;
  constraints: string;
  sample_tests: SampleTest[];
  time_limit_ms: number;
  memory_limit_kb: number;
  max_points: number;
}

export interface TimelineItem {
  position: number;
  status: ProgressStatus | null;
  awarded_points: number;
}

export interface WorkspaceResponse {
  state: WorkspaceState;
  server_time: string;
  competition_id: string;
  total_problems: number;
  solved_count: number;
  total_score: number;
  session_ends_at?: string | null;
  session_remaining_seconds?: number | null;
  problem?: ProblemParticipantView | null;
  problem_opened_at?: string | null;
  problem_expires_at?: string | null;
  problem_remaining_seconds?: number | null;
  available_points?: number | null;
  timeline: TimelineItem[];
}
