"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { authApi } from "@/lib/api";
import type {
  LoginPayload,
  ProfileUpdatePayload,
  RegisterPayload,
  UserPublic,
} from "@/types/auth";

interface AuthContextValue {
  user: UserPublic | null;
  token: string | null;
  loading: boolean;
  login: (payload: LoginPayload) => Promise<UserPublic>;
  register: (payload: RegisterPayload) => Promise<UserPublic>;
  logout: () => Promise<void>;
  updateProfile: (payload: ProfileUpdatePayload) => Promise<UserPublic>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const TOKEN_STORAGE_KEY = "nexcode-access-token";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const clearSession = useCallback(() => {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    const stored = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!stored) {
      setToken(null);
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await authApi.me(stored);
      setToken(stored);
      setUser(me);
    } catch {
      clearSession();
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const login = async (payload: LoginPayload): Promise<UserPublic> => {
    const res = await authApi.login(payload);
    window.localStorage.setItem(TOKEN_STORAGE_KEY, res.access_token);
    setToken(res.access_token);
    setUser(res.user);
    return res.user;
  };

  const register = async (payload: RegisterPayload): Promise<UserPublic> => {
    const res = await authApi.register(payload);
    window.localStorage.setItem(TOKEN_STORAGE_KEY, res.access_token);
    setToken(res.access_token);
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    if (token) {
      try {
        await authApi.logout(token);
      } catch {
        // Proceed with local sign-out even if token already expired
      }
    }
    clearSession();
  };

  const updateProfile = async (payload: ProfileUpdatePayload): Promise<UserPublic> => {
    if (!token) {
      throw new Error("Not authenticated");
    }
    const updated = await authApi.updateMe(token, payload);
    setUser(updated);
    return updated;
  };

  return (
    <AuthContext.Provider
      value={{ user, token, loading, login, register, logout, updateProfile, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
