export type UserRole = "ADMIN" | "ORGANIZER" | "PARTICIPANT";

export interface UserPublic {
  id: string;
  full_name: string;
  username: string;
  email: string;
  role: UserRole;
  university: string;
  class_name: string;
  is_active: boolean;
  created_at: string;
  last_login_at?: string | null;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  expires_at: string;
  user: UserPublic;
}

export interface RegisterPayload {
  full_name: string;
  username: string;
  email: string;
  password: string;
  university: string;
  class_name: string;
}

export interface LoginPayload {
  identifier: string;
  password: string;
}

export interface ProfileUpdatePayload {
  full_name?: string;
  university?: string;
  class_name?: string;
}
