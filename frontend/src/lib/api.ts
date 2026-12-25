import type {
  AuthResponse,
  LoginPayload,
  ProfileUpdatePayload,
  RegisterPayload,
  UserPublic,
  UserRole,
} from "@/types/auth";
import type {
  CompetitionCreatePayload,
  CompetitionPublic,
  CompetitionUpdatePayload,
  RegistrationAdminItem,
  RegistrationPublic,
} from "@/types/competition";
import type { ProblemAdmin, ProblemFields, ProblemLibraryItem, WorkspaceResponse } from "@/types/problem";
import type { SubmissionDetail, SubmissionPublic } from "@/types/submission";
import type { IntegrityEvent, ParticipantRisk, ReviewStatus } from "@/types/integrity";
import type { IntegritySettings } from "@/types/competition";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000/api/v1";

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(message: string, status: number, detail: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

function extractErrorMessage(data: unknown, fallback: string): string {
  if (!data || typeof data !== "object") {
    return fallback;
  }
  const detail = (data as { detail?: unknown }).detail;
  if (typeof detail === "string") {
    return detail;
  }
  if (detail && typeof detail === "object" && typeof (detail as { message?: unknown }).message === "string") {
    return (detail as { message: string }).message;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as { msg?: string };
    if (first?.msg) {
      return first.msg;
    }
  }
  return fallback;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {},
): Promise<T> {
  const { token, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has("Content-Type") && rest.body) {
    mergedHeaders.set("Content-Type", "application/json");
  }
  if (token) {
    mergedHeaders.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: mergedHeaders,
  });

  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    throw new ApiError(
      extractErrorMessage(payload, `Request failed with status ${response.status}`),
      response.status,
      payload && typeof payload === "object" ? (payload as { detail?: unknown }).detail : null,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const authApi = {
  register(payload: RegisterPayload) {
    return apiRequest<AuthResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  login(payload: LoginPayload) {
    return apiRequest<AuthResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  logout(token: string) {
    return apiRequest<{ message: string }>("/auth/logout", {
      method: "POST",
      token,
    });
  },
  me(token: string) {
    return apiRequest<UserPublic>("/auth/me", {
      method: "GET",
      token,
    });
  },
  updateMe(token: string, payload: ProfileUpdatePayload) {
    return apiRequest<UserPublic>("/auth/me", {
      method: "PATCH",
      token,
      body: JSON.stringify(payload),
    });
  },
};

export const competitionsApi = {
  list(token?: string | null) {
    return apiRequest<{ items: CompetitionPublic[]; total: number }>("/competitions", {
      method: "GET",
      token,
    });
  },
  get(competitionId: string, token?: string | null) {
    return apiRequest<CompetitionPublic>(`/competitions/${competitionId}`, {
      method: "GET",
      token,
    });
  },
  register(competitionId: string, token: string) {
    return apiRequest<RegistrationPublic>(`/competitions/${competitionId}/register`, {
      method: "POST",
      token,
    });
  },
  start(competitionId: string, token: string) {
    return apiRequest<RegistrationPublic>(`/competitions/${competitionId}/start`, {
      method: "POST",
      token,
    });
  },
};

export const adminUsersApi = {
  list(token: string, params?: { search?: string; role?: UserRole | "" }) {
    const query = new URLSearchParams();
    if (params?.search) query.set("search", params.search);
    if (params?.role) query.set("role", params.role);
    const qs = query.toString();
    return apiRequest<{ items: UserPublic[]; total: number }>(
      `/admin/users${qs ? `?${qs}` : ""}`,
      { method: "GET", token },
    );
  },
  updateStatus(token: string, userId: string, is_active: boolean) {
    return apiRequest<UserPublic>(`/admin/users/${userId}/status`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ is_active }),
    });
  },
  updateRole(token: string, userId: string, role: UserRole) {
    return apiRequest<UserPublic>(`/admin/users/${userId}/role`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ role }),
    });
  },
};

export const adminCompetitionsApi = {
  list(token: string) {
    return apiRequest<{ items: CompetitionPublic[]; total: number }>("/admin/competitions", {
      method: "GET",
      token,
    });
  },
  create(token: string, payload: CompetitionCreatePayload) {
    return apiRequest<CompetitionPublic>("/admin/competitions", {
      method: "POST",
      token,
      body: JSON.stringify(payload),
    });
  },
  update(token: string, competitionId: string, payload: CompetitionUpdatePayload) {
    return apiRequest<CompetitionPublic>(`/admin/competitions/${competitionId}`, {
      method: "PATCH",
      token,
      body: JSON.stringify(payload),
    });
  },
  remove(token: string, competitionId: string) {
    return apiRequest<void>(`/admin/competitions/${competitionId}`, {
      method: "DELETE",
      token,
    });
  },
  publish(token: string, competitionId: string) {
    return apiRequest<CompetitionPublic>(`/admin/competitions/${competitionId}/publish`, {
      method: "POST",
      token,
    });
  },
  unpublish(token: string, competitionId: string) {
    return apiRequest<CompetitionPublic>(`/admin/competitions/${competitionId}/unpublish`, {
      method: "POST",
      token,
    });
  },
  start(token: string, competitionId: string) {
    return apiRequest<CompetitionPublic>(`/admin/competitions/${competitionId}/start`, {
      method: "POST",
      token,
    });
  },
  end(token: string, competitionId: string) {
    return apiRequest<CompetitionPublic>(`/admin/competitions/${competitionId}/end`, {
      method: "POST",
      token,
    });
  },
  registrations(token: string, competitionId: string) {
    return apiRequest<{ items: RegistrationAdminItem[]; total: number }>(
      `/admin/competitions/${competitionId}/registrations`,
      { method: "GET", token },
    );
  },
};

export const workspaceApi = {
  get(competitionId: string, token: string) {
    return apiRequest<WorkspaceResponse>(`/competitions/${competitionId}/workspace`, {
      method: "GET",
      token,
    });
  },
};

export const adminProblemsApi = {
  list(token: string, competitionId: string) {
    return apiRequest<{ items: ProblemAdmin[]; total: number }>(
      `/admin/competitions/${competitionId}/problems`,
      { method: "GET", token },
    );
  },
  create(token: string, competitionId: string, payload: ProblemFields) {
    return apiRequest<ProblemAdmin>(`/admin/competitions/${competitionId}/problems`, {
      method: "POST",
      token,
      body: JSON.stringify(payload),
    });
  },
  update(token: string, competitionId: string, problemId: string, payload: Partial<ProblemFields>) {
    return apiRequest<ProblemAdmin>(`/admin/competitions/${competitionId}/problems/${problemId}`, {
      method: "PATCH",
      token,
      body: JSON.stringify(payload),
    });
  },
  remove(token: string, competitionId: string, problemId: string) {
    return apiRequest<void>(`/admin/competitions/${competitionId}/problems/${problemId}`, {
      method: "DELETE",
      token,
    });
  },
  reorder(token: string, competitionId: string, problemIds: string[]) {
    return apiRequest<{ items: ProblemAdmin[]; total: number }>(
      `/admin/competitions/${competitionId}/problems/order`,
      { method: "PUT", token, body: JSON.stringify({ problem_ids: problemIds }) },
    );
  },
  library(token: string, competitionId: string) {
    return apiRequest<{ items: ProblemLibraryItem[]; total: number }>(
      `/admin/competitions/${competitionId}/problems/library`,
      { method: "GET", token },
    );
  },
  addFromLibrary(token: string, competitionId: string, libraryId: string) {
    return apiRequest<ProblemAdmin>(
      `/admin/competitions/${competitionId}/problems/from-library`,
      { method: "POST", token, body: JSON.stringify({ library_id: libraryId }) },
    );
  },
};

export const submissionsApi = {
  submit(token: string, competitionId: string, payload: { problem_id: string; language: string; source_code: string }) {
    return apiRequest<SubmissionPublic>(`/competitions/${competitionId}/submissions`, {
      method: "POST",
      token,
      body: JSON.stringify(payload),
    });
  },
  list(token: string, competitionId: string, problemId?: string) {
    const qs = problemId ? `?problem_id=${encodeURIComponent(problemId)}` : "";
    return apiRequest<{ items: SubmissionPublic[]; total: number }>(`/competitions/${competitionId}/submissions${qs}`, {
      method: "GET",
      token,
    });
  },
  get(token: string, competitionId: string, submissionId: string) {
    return apiRequest<SubmissionDetail>(`/competitions/${competitionId}/submissions/${submissionId}`, {
      method: "GET",
      token,
    });
  },
};

export const integrityApi = {
  summary(token: string, competitionId: string) {
    return apiRequest<{ items: ParticipantRisk[]; total: number }>(`/admin/competitions/${competitionId}/integrity`, { token });
  },
  events(token: string, competitionId: string, userId?: string) {
    const qs = userId ? `?user_id=${encodeURIComponent(userId)}` : "";
    return apiRequest<{ items: IntegrityEvent[]; total: number }>(`/admin/competitions/${competitionId}/integrity/events${qs}`, { token });
  },
  review(token: string, eventId: string, review_status: ReviewStatus, review_notes: string) {
    return apiRequest<IntegrityEvent>(`/admin/integrity-events/${eventId}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ review_status, review_notes }),
    });
  },
  getSettings(token: string, competitionId: string) {
    return apiRequest<IntegritySettings>(`/admin/competitions/${competitionId}/integrity/settings`, { token });
  },
  saveSettings(token: string, competitionId: string, settings: IntegritySettings) {
    return apiRequest<IntegritySettings>(`/admin/competitions/${competitionId}/integrity/settings`, {
      method: "PUT",
      token,
      body: JSON.stringify(settings),
    });
  },
  submission(token: string, competitionId: string, submissionId: string) {
    return apiRequest<SubmissionDetail & { username: string }>(`/admin/competitions/${competitionId}/submissions/${submissionId}`, { token });
  },
};

export interface ResultsRow {
  rank: number;
  username: string;
  full_name: string;
  email: string;
  university: string;
  class_name: string;
  total_score: number;
  solved_count: number;
  last_score_at: string | null;
  problems: { status: "SOLVED" | "EXPIRED" | "UNLOCKED" | "LOCKED"; points: number }[];
}

export interface CompetitionStats {
  participants: { registered: number; started: number; finished: number };
  submissions: { total: number; by_verdict: Record<string, number>; by_language: Record<string, number> };
  problems: {
    position: number;
    title: string;
    opened: number;
    attempted: number;
    solved: number;
    expired: number;
    submissions: number;
    average_points: number;
    average_solve_seconds: number | null;
  }[];
}

export const analyticsApi = {
  results(token: string, competitionId: string) {
    return apiRequest<{ competition: { id: string; title: string }; problems: { id: string; title: string; position: number }[]; rows: ResultsRow[] }>(
      `/admin/competitions/${competitionId}/results`,
      { token },
    );
  },
  stats(token: string, competitionId: string) {
    return apiRequest<CompetitionStats>(`/admin/competitions/${competitionId}/stats`, { token });
  },
  async downloadCsv(token: string, competitionId: string) {
    const res = await fetch(`${API_BASE_URL}/admin/competitions/${competitionId}/results.csv`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new ApiError("The CSV couldn't be generated.", res.status);
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = `nexcode-results-${competitionId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },
};
