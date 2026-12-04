"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Search,
  Shield,
  Trophy,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { adminCompetitionsApi, adminUsersApi, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { UserPublic, UserRole } from "@/types/auth";
import type { CompetitionPublic } from "@/types/competition";

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, token, loading } = useAuth();

  const [users, setUsers] = useState<UserPublic[]>([]);
  const [competitions, setCompetitions] = useState<CompetitionPublic[]>([]);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "">("");
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const isStaff = user?.role === "ADMIN" || user?.role === "ORGANIZER";

  const loadData = useCallback(async () => {
    if (!token || !isStaff) return;
    setFetching(true);
    setError(null);
    try {
      const [usersRes, compsRes] = await Promise.all([
        adminUsersApi.list(token, { search: search.trim() || undefined, role: roleFilter }),
        adminCompetitionsApi.list(token),
      ]);
      setUsers(usersRes.items);
      setCompetitions(compsRes.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load admin data.");
    } finally {
      setFetching(false);
    }
  }, [token, isStaff, search, roleFilter]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    } else if (!loading && user && !isStaff) {
      router.replace("/dashboard");
    }
  }, [loading, user, isStaff, router]);

  useEffect(() => {
    if (token && isStaff) {
      void loadData();
    }
  }, [token, isStaff, loadData]);

  const handleToggleStatus = async (target: UserPublic) => {
    if (!token) return;
    setError(null);
    setActionMessage(null);
    try {
      const updated = await adminUsersApi.updateStatus(token, target.id, !target.is_active);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setActionMessage(
        `Account @${updated.username} is now ${updated.is_active ? "active" : "deactivated"}.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update account status.");
    }
  };

  const handleRoleChange = async (target: UserPublic, nextRole: UserRole) => {
    if (!token || target.role === nextRole) return;
    setError(null);
    setActionMessage(null);
    try {
      const updated = await adminUsersApi.updateRole(token, target.id, nextRole);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setActionMessage(`Updated @${updated.username} role to ${updated.role}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update user role.");
    }
  };

  if (loading || !user || !isStaff) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <Card>
          <p className="text-sm text-slate-500 dark:text-slate-400">Checking permissions...</p>
        </Card>
      </div>
    );
  }

  const activeUsersCount = users.filter((u) => u.is_active).length;
  const liveCompsCount = competitions.filter((c) => c.status === "LIVE").length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Badge variant="brand" className="mb-2">
            <Shield className="h-3.5 w-3.5" />
            {user.role} Console
          </Badge>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Admin & Organizer Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage university participant accounts, organizer permissions, and competitions.
          </p>
        </div>

        <Link
          href="/admin/competitions"
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
        >
          <CalendarClock className="h-4 w-4" />
          Manage Competitions
        </Link>
      </div>

      {/* Overview Metrics */}
      <div className="mb-8 grid gap-5 sm:grid-cols-3">
        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Loaded Accounts
            </span>
            <Users className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {users.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {activeUsersCount} active accounts
          </p>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Competitions
            </span>
            <Trophy className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {competitions.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {liveCompsCount} currently LIVE
          </p>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Total Registrations
            </span>
            <UserCheck className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {competitions.reduce((sum, c) => sum + c.registration_count, 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Across all contests
          </p>
        </Card>
      </div>

      {error && (
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
          {error}
        </div>
      )}

      {actionMessage && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">
          {actionMessage}
        </div>
      )}

      {/* User Directory */}
      <Card>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">User Management</h2>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, username, email..."
                aria-label="Search users"
                className="rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as UserRole | "")}
              aria-label="Filter by role"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="">All roles</option>
              <option value="PARTICIPANT">PARTICIPANT</option>
              <option value="ORGANIZER">ORGANIZER</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <tr>
                <th className="py-3 pr-4">Participant</th>
                <th className="py-3 pr-4">University / Cohort</th>
                <th className="py-3 pr-4">Role</th>
                <th className="py-3 pr-4">Status</th>
                {user.role === "ADMIN" && <th className="py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {fetching ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500 dark:text-slate-400">
                    Loading users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500 dark:text-slate-400">
                    No matching users found.
                  </td>
                </tr>
              ) : (
                users.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {item.full_name}
                      </div>
                      <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        @{item.username} · {item.email}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-slate-700 dark:text-slate-300">
                      <div>{item.university}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {item.class_name}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      {user.role === "ADMIN" && item.id !== user.id ? (
                        <select
                          value={item.role}
                          onChange={(e) => handleRoleChange(item, e.target.value as UserRole)}
                          aria-label={`Role for ${item.username}`}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        >
                          <option value="PARTICIPANT">PARTICIPANT</option>
                          <option value="ORGANIZER">ORGANIZER</option>
                          <option value="ADMIN">ADMIN</option>
                        </select>
                      ) : (
                        <Badge variant={item.role === "PARTICIPANT" ? "neutral" : "brand"}>
                          {item.role}
                        </Badge>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <Badge variant={item.is_active ? "success" : "danger"}>
                        {item.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    {user.role === "ADMIN" && (
                      <td className="py-3 text-right">
                        {item.id !== user.id && (
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            {item.is_active ? (
                              <>
                                <UserX className="h-3.5 w-3.5 text-rose-500" />
                                Deactivate
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5 text-emerald-500" />
                                Activate
                              </>
                            )}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
