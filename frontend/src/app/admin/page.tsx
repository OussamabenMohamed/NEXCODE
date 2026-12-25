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
import { Alert, Badge, Button, Card, LoadingState, PageHeader, buttonClasses } from "@/components/ui";
import { adminCompetitionsApi, adminUsersApi, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { UserPublic, UserRole } from "@/types/auth";
import type { CompetitionPublic } from "@/types/competition";

const controlClass =
  "rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm text-ink transition-colors placeholder:text-ink-muted/70 focus-visible:border-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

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
        <LoadingState message="Checking permissions..." />
      </div>
    );
  }

  const activeUsersCount = users.filter((u) => u.is_active).length;
  const liveCompsCount = competitions.filter((c) => c.status === "LIVE").length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow={
          <Badge variant="brand">
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            {user.role} Console
          </Badge>
        }
        title="Admin & Organizer Dashboard"
        description="Manage university participant accounts, organizer permissions, and competitions."
        actions={
          <Link href="/admin/competitions" className={buttonClasses({ size: "md" })}>
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
            Manage Competitions
          </Link>
        }
      />

      {/* Overview Metrics */}
      <div className="mb-8 grid gap-5 sm:grid-cols-3">
        <Card>
          <div className="flex items-center justify-between">
            <span className="type-label">Loaded Accounts</span>
            <Users className="h-4 w-4 text-brand-fg" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums text-ink">{users.length}</p>
          <p className="mt-1 type-body-sm">{activeUsersCount} active accounts</p>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <span className="type-label">Competitions</span>
            <Trophy className="h-4 w-4 text-success-fg" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums text-ink">{competitions.length}</p>
          <p className="mt-1 type-body-sm">{liveCompsCount} currently LIVE</p>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <span className="type-label">Total Registrations</span>
            <UserCheck className="h-4 w-4 text-warning-fg" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums text-ink">
            {competitions.reduce((sum, c) => sum + c.registration_count, 0)}
          </p>
          <p className="mt-1 type-body-sm">Across all contests</p>
        </Card>
      </div>

      {error && (
        <Alert variant="danger" className="mb-5">
          {error}
        </Alert>
      )}

      {actionMessage && (
        <Alert variant="success" className="mb-5">
          {actionMessage}
        </Alert>
      )}

      {/* User Directory */}
      <Card>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <h2 className="type-section-title">User Management</h2>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, username, email..."
                aria-label="Search users"
                className={`${controlClass} py-2 pl-9 pr-3`}
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as UserRole | "")}
              aria-label="Filter by role"
              className={controlClass}
            >
              <option value="">All roles</option>
              <option value="PARTICIPANT">PARTICIPANT</option>
              <option value="ORGANIZER">ORGANIZER</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>
        </div>

        <div className="-mx-6 overflow-x-auto px-6">
          <table className="w-full min-w-[640px] text-left text-sm">
            <caption className="sr-only">User directory</caption>
            <thead className="border-b border-line text-xs uppercase text-ink-muted">
              <tr>
                <th scope="col" className="py-3 pr-4 font-semibold">Participant</th>
                <th scope="col" className="py-3 pr-4 font-semibold">University / Cohort</th>
                <th scope="col" className="py-3 pr-4 font-semibold">Role</th>
                <th scope="col" className="py-3 pr-4 font-semibold">Status</th>
                {user.role === "ADMIN" && (
                  <th scope="col" className="py-3 text-right font-semibold">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {fetching ? (
                <tr>
                  <td colSpan={5}>
                    <LoadingState card={false} message="Loading users..." className="py-6" />
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center type-body">
                    No matching users found.
                  </td>
                </tr>
              ) : (
                users.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-ink">{item.full_name}</div>
                      <div className="font-mono text-xs text-ink-muted">
                        @{item.username} · {item.email}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-ink-secondary">
                      <div>{item.university}</div>
                      <div className="text-xs text-ink-muted">{item.class_name}</div>
                    </td>
                    <td className="py-3 pr-4">
                      {user.role === "ADMIN" && item.id !== user.id ? (
                        <select
                          value={item.role}
                          onChange={(e) => handleRoleChange(item, e.target.value as UserRole)}
                          aria-label={`Role for ${item.username}`}
                          className="rounded-lg border border-line-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink focus-visible:border-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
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
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleToggleStatus(item)}
                          >
                            {item.is_active ? (
                              <>
                                <UserX className="h-3.5 w-3.5 text-danger-fg" aria-hidden="true" />
                                Deactivate
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5 text-success-fg" aria-hidden="true" />
                                Activate
                              </>
                            )}
                          </Button>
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
