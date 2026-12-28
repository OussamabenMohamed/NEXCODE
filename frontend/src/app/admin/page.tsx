"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarClock,
  RefreshCw,
  Shield,
  Trophy,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  PageHeader,
  Skeleton,
  TableContainer,
  buttonClasses,
} from "@/components/ui";
import { ConfirmDialog } from "@/components/dialog";
import { Input, Select } from "@/components/form";
import {
  AdminBreadcrumbs,
  AdminCompetitionStatusBadges,
  AdminStatCard,
} from "@/components/admin-chrome";
import { adminCompetitionsApi, adminUsersApi, ApiError } from "@/lib/api";
import { formatCompetitionDateTime } from "@/lib/competition-display";
import { useAuth } from "@/lib/auth-context";
import type { UserPublic, UserRole } from "@/types/auth";
import type { CompetitionPublic, CompetitionStatus } from "@/types/competition";

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

function accountInitial(user: UserPublic): string {
  const source = user.full_name.trim() || user.username;
  return source.charAt(0).toUpperCase();
}

function formatRoleLabel(role: UserRole): string {
  if (role === "ADMIN") return "Admin";
  if (role === "ORGANIZER") return "Organizer";
  return "Participant";
}

const QUICK_ACCESS_LIMIT = 4;
const STATUS_PRIORITY: Record<CompetitionStatus, number> = {
  LIVE: 0,
  PUBLISHED: 1,
  DRAFT: 2,
  ENDED: 3,
};

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, token, loading } = useAuth();
  const isStaff = user?.role === "ADMIN" || user?.role === "ORGANIZER";
  const isAdmin = user?.role === "ADMIN";

  const [users, setUsers] = useState<UserPublic[]>([]);
  const [userTotal, setUserTotal] = useState(0);
  const [competitions, setCompetitions] = useState<CompetitionPublic[]>([]);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  const [roleFilter, setRoleFilter] = useState<UserRole | "">("");

  const [usersLoading, setUsersLoading] = useState(true);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [compsLoading, setCompsLoading] = useState(true);
  const [compsLoaded, setCompsLoaded] = useState(false);
  const [compsError, setCompsError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Access/role confirmation dialogs
  const [statusTarget, setStatusTarget] = useState<UserPublic | null>(null);
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [roleTarget, setRoleTarget] = useState<{ user: UserPublic; role: UserRole } | null>(null);
  const [roleSaving, setRoleSaving] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);

  const usersSeq = useRef(0);
  const compsSeq = useRef(0);

  const loadUsers = useCallback(async () => {
    if (!token || !isStaff) return;
    const seq = ++usersSeq.current;
    setUsersLoading(true);
    setUsersError(null);
    try {
      const res = await adminUsersApi.list(token, {
        search: debouncedSearch || undefined,
        role: roleFilter,
      });
      if (seq !== usersSeq.current) return;
      setUsers(res.items);
      setUserTotal(res.total);
      setUsersLoaded(true);
    } catch (err) {
      if (seq !== usersSeq.current) return;
      setUsersError(err instanceof ApiError ? err.message : "Failed to load accounts.");
    } finally {
      if (seq === usersSeq.current) setUsersLoading(false);
    }
  }, [token, isStaff, debouncedSearch, roleFilter]);

  const loadCompetitions = useCallback(async () => {
    if (!token || !isStaff) return;
    const seq = ++compsSeq.current;
    setCompsLoading(true);
    setCompsError(null);
    try {
      const res = await adminCompetitionsApi.list(token);
      if (seq !== compsSeq.current) return;
      setCompetitions(res.items);
      setCompsLoaded(true);
    } catch (err) {
      if (seq !== compsSeq.current) return;
      setCompsError(err instanceof ApiError ? err.message : "Failed to load competitions.");
    } finally {
      if (seq === compsSeq.current) setCompsLoading(false);
    }
  }, [token, isStaff]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    } else if (!loading && user && !isStaff) {
      router.replace("/dashboard");
    }
  }, [loading, user, isStaff, router]);

  useEffect(() => {
    if (token && isStaff) void loadUsers();
  }, [token, isStaff, loadUsers]);

  useEffect(() => {
    if (token && isStaff) void loadCompetitions();
  }, [token, isStaff, loadCompetitions]);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.all([loadUsers(), loadCompetitions()]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleResetFilters = () => {
    setSearch("");
    setRoleFilter("");
  };

  const handleToggleStatus = async () => {
    if (!token || !statusTarget) return;
    setStatusSaving(true);
    setStatusError(null);
    setActionMessage(null);
    try {
      const updated = await adminUsersApi.updateStatus(token, statusTarget.id, !statusTarget.is_active);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setActionMessage(`Account @${updated.username} is now ${updated.is_active ? "active" : "deactivated"}.`);
      setStatusTarget(null);
    } catch (err) {
      setStatusError(err instanceof ApiError ? err.message : "Failed to update account status.");
    } finally {
      setStatusSaving(false);
    }
  };

  const handleRoleChange = async () => {
    if (!token || !roleTarget) return;
    setRoleSaving(true);
    setRoleError(null);
    setActionMessage(null);
    try {
      const updated = await adminUsersApi.updateRole(token, roleTarget.user.id, roleTarget.role);
      setUsers((prev) => {
        const next = prev.map((u) => (u.id === updated.id ? updated : u));
        if (roleFilter && updated.role !== roleFilter) {
          return next.filter((u) => u.id !== updated.id);
        }
        return next;
      });
      if (roleFilter && updated.role !== roleFilter) {
        setUserTotal((prev) => Math.max(0, prev - 1));
      }
      setActionMessage(`Updated @${updated.username} role to ${formatRoleLabel(updated.role)}.`);
      setRoleTarget(null);
    } catch (err) {
      setRoleError(err instanceof ApiError ? err.message : "Failed to update user role.");
    } finally {
      setRoleSaving(false);
    }
  };

  const statusCounts = useMemo(() => {
    const counts: Record<CompetitionStatus, number> = {
      DRAFT: 0,
      PUBLISHED: 0,
      LIVE: 0,
      ENDED: 0,
    };
    for (const comp of competitions) counts[comp.status] += 1;
    return counts;
  }, [competitions]);

  const totalRegistrations = useMemo(
    () => competitions.reduce((sum, comp) => sum + comp.registration_count, 0),
    [competitions],
  );

  const quickCompetitions = useMemo(
    () =>
      [...competitions]
        .sort((a, b) => {
          const statusDelta = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
          if (statusDelta !== 0) return statusDelta;
          return new Date(b.start_time).getTime() - new Date(a.start_time).getTime();
        })
        .slice(0, QUICK_ACCESS_LIMIT),
    [competitions],
  );

  if (loading || !user || !isStaff) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingState message={loading ? "Checking permissions..." : "Redirecting..."} />
      </div>
    );
  }

  const activeLoadedCount = users.filter((item) => item.is_active).length;
  const filtersActive = Boolean(debouncedSearch || roleFilter || search.trim());
  const accountsLoading = usersLoading && !usersLoaded;
  const compsStatLoading = compsLoading && !compsLoaded;
  const loadErrorMessage = [usersError, compsError].filter(Boolean).join(" ");

  const accountsHint = !usersLoaded
    ? usersError
      ? "Could not load accounts"
      : "Loading account summary..."
    : filtersActive
      ? `${activeLoadedCount} active in the ${users.length} shown`
      : userTotal > users.length
        ? `${activeLoadedCount} active · showing ${users.length} of ${userTotal}`
        : `${activeLoadedCount} active · ${Math.max(0, userTotal - activeLoadedCount)} inactive`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <AdminBreadcrumbs items={[{ label: "Admin dashboard" }]} />
      <PageHeader
        eyebrow={
          <Badge variant="brand">
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            {user.role} console
          </Badge>
        }
        title="Admin & Organizer Dashboard"
        description="Manage participant accounts, organize competitions, and open problem, integrity, and results tools."
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              loading={refreshing}
              disabled={usersLoading || compsLoading}
              onClick={() => void handleRefresh()}
            >
              {!refreshing && <RefreshCw className="h-4 w-4" aria-hidden="true" />}
              Refresh
            </Button>
            <Link href="/admin/competitions" className={buttonClasses({ size: "md" })}>
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
              Manage competitions
            </Link>
          </>
        }
      />

      {loadErrorMessage && (
        <Alert
          variant="danger"
          className="mb-6"
          title="Some dashboard data could not be refreshed"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{loadErrorMessage}</span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={refreshing}
              onClick={() => void handleRefresh()}
            >
              Retry
            </Button>
          </div>
        </Alert>
      )}

      {actionMessage && (
        <Alert variant="success" className="mb-6">
          {actionMessage}
        </Alert>
      )}

      {/* Overview metrics — all values come from the live admin endpoints. */}
      <section aria-labelledby="admin-overview-heading" className="mb-6">
        <h2 id="admin-overview-heading" className="sr-only">
          Overview metrics
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <AdminStatCard
            label={filtersActive ? "Matching accounts" : "Accounts"}
            value={usersLoaded ? userTotal : "—"}
            hint={accountsHint}
            icon={<Users className="h-4 w-4" />}
            tone="brand"
            loading={accountsLoading}
          />
          <AdminStatCard
            label="Competitions"
            value={compsLoaded ? competitions.length : "—"}
            hint={
              compsLoaded
                ? competitions.length === 0
                  ? "No competitions created yet"
                  : `${statusCounts.DRAFT} draft · ${statusCounts.PUBLISHED} published · ${statusCounts.LIVE} live · ${statusCounts.ENDED} ended`
                : compsError
                  ? "Could not load competitions"
                  : "Loading competition summary..."
            }
            icon={<Trophy className="h-4 w-4" />}
            tone="success"
            loading={compsStatLoading}
          />
          <AdminStatCard
            label="Live now"
            value={compsLoaded ? statusCounts.LIVE : "—"}
            hint={
              compsLoaded
                ? statusCounts.LIVE > 0
                  ? `${statusCounts.PUBLISHED} published upcoming`
                  : `${statusCounts.PUBLISHED} published · ${statusCounts.DRAFT} draft`
                : compsError
                  ? "Could not load competitions"
                  : "Loading live status..."
            }
            icon={<CalendarClock className="h-4 w-4" />}
            tone="warning"
            loading={compsStatLoading}
          />
          <AdminStatCard
            label="Total registrations"
            value={compsLoaded ? totalRegistrations : "—"}
            hint={
              compsLoaded
                ? competitions.length > 0
                  ? `Across ${competitions.length} competition${competitions.length === 1 ? "" : "s"}`
                  : "No registrations yet"
                : compsError
                  ? "Could not load competitions"
                  : "Loading registration totals..."
            }
            icon={<UserCheck className="h-4 w-4" />}
            tone="neutral"
            loading={compsStatLoading}
          />
        </div>
      </section>

      {/* Quick access using real competition statuses and registration counts. */}
      <Card className="mb-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="type-section-title">Competition quick access</h2>
            <p className="mt-1 type-body-sm">
              Open the latest active or scheduled competitions and their management tools.
            </p>
          </div>
          <Link
            href="/admin/competitions"
            className={buttonClasses({ variant: "secondary", size: "sm" })}
          >
            All competitions
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {compsLoading && !compsLoaded ? (
          <div
            role="status"
            aria-label="Loading competitions"
            className="mt-4 grid gap-3 sm:grid-cols-2"
          >
            {Array.from({ length: 2 }).map((_, index) => (
              <div key={index} className="rounded-xl border border-line p-4">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="mt-3 h-5 w-3/4" />
                <Skeleton className="mt-2 h-3.5 w-1/2" />
                <Skeleton className="mt-4 h-8 w-full" />
              </div>
            ))}
            <span className="sr-only">Loading competitions...</span>
          </div>
        ) : compsError && !compsLoaded ? (
          <Alert variant="warning" className="mt-4">
            Competition quick access is unavailable. Use Retry above to try again.
          </Alert>
        ) : competitions.length === 0 ? (
          <EmptyState
            icon={<Trophy className="h-5 w-5" aria-hidden="true" />}
            title="No competitions yet"
            description="Create the first competition to add problems, review integrity signals, and track results."
            action={
              <Link href="/admin/competitions" className={buttonClasses({ size: "sm" })}>
                Create a competition
              </Link>
            }
          />
        ) : (
          <>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {quickCompetitions.map((comp) => (
                <li key={comp.id} className="min-w-0 rounded-xl border border-line bg-surface-muted/40 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <AdminCompetitionStatusBadges competition={comp} showVisibility={false} />
                    <span className="font-mono text-xs text-ink-muted">/{comp.slug}</span>
                  </div>
                  <h3 className="mt-2 break-words type-card-title">{comp.title}</h3>
                  <p className="mt-1 type-body-sm">
                    {formatCompetitionDateTime(comp.start_time)} · {comp.registration_count} registered
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link
                      href={`/admin/competitions/${comp.id}/problems`}
                      aria-label={`Problems for ${comp.title}`}
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                    >
                      Problems
                    </Link>
                    <Link
                      href={`/admin/competitions/${comp.id}/integrity`}
                      aria-label={`Integrity review for ${comp.title}`}
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                    >
                      Integrity
                    </Link>
                    <Link
                      href={`/admin/competitions/${comp.id}/results`}
                      aria-label={`Results for ${comp.title}`}
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                    >
                      Results
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
            {competitions.length > QUICK_ACCESS_LIMIT && (
              <p className="mt-3 text-right type-body-sm">
                Showing {quickCompetitions.length} of {competitions.length} competitions.{" "}
                <Link
                  href="/admin/competitions"
                  className="font-semibold text-brand-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                >
                  View all
                </Link>
              </p>
            )}
          </>
        )}
      </Card>

      {/* User directory */}
      <Card>
        <div className="mb-4">
          <h2 className="type-section-title">User management</h2>
          <p className="mt-1 type-body-sm">
            {isAdmin
              ? "Search accounts and manage roles or access. Role and status changes are administrator-only."
              : "Search the account directory. Only administrators can change roles or activate/deactivate accounts."}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px_auto] sm:items-end">
          <Input
            id="admin-user-search"
            type="search"
            label="Search accounts"
            placeholder="Name, username, or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select
            id="admin-role-filter"
            label="Role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as UserRole | "")}
          >
            <option value="">All roles</option>
            <option value="PARTICIPANT">Participant</option>
            <option value="ORGANIZER">Organizer</option>
            <option value="ADMIN">Admin</option>
          </Select>
          <Button
            type="button"
            variant="secondary"
            disabled={!search && !roleFilter}
            onClick={handleResetFilters}
            className="sm:mb-0.5"
          >
            Reset filters
          </Button>
        </div>

        <div
          className="mb-3 mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted"
          aria-live="polite"
        >
          <span>
            {usersLoading
              ? "Loading accounts..."
              : usersLoaded
                ? `Showing ${users.length} of ${userTotal} ${filtersActive ? "matching " : ""}account${userTotal === 1 ? "" : "s"}`
                : "Accounts unavailable"}
          </span>
          {(debouncedSearch !== search.trim() || roleFilter) && !usersLoading && usersLoaded ? (
            <span>Filters applied to the directory.</span>
          ) : null}
        </div>

        <TableContainer ariaLabel="User directory" className="sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
          <table className="w-full min-w-[760px] text-left text-sm">
            <caption className="sr-only">User directory</caption>
            <thead className="border-b border-line text-xs uppercase text-ink-muted">
              <tr>
                <th scope="col" className="py-3 pr-4 font-semibold">
                  Participant
                </th>
                <th scope="col" className="py-3 pr-4 font-semibold">
                  University / cohort
                </th>
                <th scope="col" className="py-3 pr-4 font-semibold">
                  Role
                </th>
                <th scope="col" className="py-3 pr-4 font-semibold">
                  Status
                </th>
                {isAdmin && (
                  <th scope="col" className="py-3 text-right font-semibold">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {usersLoading ? (
                Array.from({ length: 4 }).map((_, index) => (
                  <tr key={index} aria-hidden="true">
                    <td className="py-3.5 pr-4">
                      <div className="flex items-center gap-3">
                        <Skeleton className="h-9 w-9 shrink-0" rounded="rounded-full" />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <Skeleton className="h-4 w-36" />
                          <Skeleton className="h-3 w-48" />
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 pr-4">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="mt-1.5 h-3 w-20" />
                    </td>
                    <td className="py-3.5 pr-4">
                      <Skeleton className="h-8 w-32" />
                    </td>
                    <td className="py-3.5 pr-4">
                      <Skeleton className="h-6 w-20" rounded="rounded-full" />
                    </td>
                    {isAdmin && (
                      <td className="py-3.5 text-right">
                        <Skeleton className="ml-auto h-8 w-24" />
                      </td>
                    )}
                  </tr>
                ))
              ) : usersError && !usersLoaded ? (
                <tr>
                  <td colSpan={isAdmin ? 5 : 4} className="py-6">
                    <EmptyState
                      icon={<Users className="h-5 w-5" aria-hidden="true" />}
                      title="Accounts could not be loaded"
                      description="Use Retry above to reload the user directory."
                      className="py-4"
                    />
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 5 : 4} className="py-6">
                    <EmptyState
                      icon={<Users className="h-5 w-5" aria-hidden="true" />}
                      title={filtersActive ? "No matching accounts" : "No accounts found"}
                      description={
                        filtersActive
                          ? "Try a different search term or role filter."
                          : "Registered accounts will appear here."
                      }
                      action={
                        filtersActive ? (
                          <Button type="button" variant="secondary" size="sm" onClick={handleResetFilters}>
                            Clear filters
                          </Button>
                        ) : undefined
                      }
                      className="py-4"
                    />
                  </td>
                </tr>
              ) : (
                users.map((item) => {
                  const isSelf = item.id === user.id;
                  return (
                    <tr key={item.id} className="align-middle">
                      <td className="py-3.5 pr-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand-fg"
                            aria-hidden="true"
                          >
                            {accountInitial(item)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                              <span className="break-words">{item.full_name}</span>
                              {isSelf && <Badge variant="neutral">You</Badge>}
                            </div>
                            <div className="break-all font-mono text-xs text-ink-muted">
                              @{item.username} · {item.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 pr-4 text-ink-secondary">
                        <div className="break-words">{item.university}</div>
                        <div className="text-xs text-ink-muted">{item.class_name}</div>
                      </td>
                      <td className="py-3.5 pr-4">
                        {isAdmin && !isSelf ? (
                          <Select
                            aria-label={`Role for @${item.username}`}
                            value={item.role}
                            disabled={roleSaving || statusSaving}
                            onChange={(e) => {
                              const nextRole = e.target.value as UserRole;
                              if (nextRole !== item.role) {
                                setRoleError(null);
                                setActionMessage(null);
                                setRoleTarget({ user: item, role: nextRole });
                              }
                            }}
                            containerClassName="w-40"
                          >
                            <option value="PARTICIPANT">Participant</option>
                            <option value="ORGANIZER">Organizer</option>
                            <option value="ADMIN">Admin</option>
                          </Select>
                        ) : (
                          <Badge variant={item.role === "PARTICIPANT" ? "neutral" : "brand"}>
                            {formatRoleLabel(item.role)}
                          </Badge>
                        )}
                      </td>
                      <td className="py-3.5 pr-4">
                        <Badge variant={item.is_active ? "success" : "danger"} dot>
                          {item.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </td>
                      {isAdmin && (
                        <td className="py-3.5 text-right">
                          {isSelf ? (
                            <span className="text-xs text-ink-muted">Current account</span>
                          ) : (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={roleSaving || statusSaving}
                              aria-label={`${item.is_active ? "Deactivate" : "Activate"} @${item.username}`}
                              onClick={() => {
                                setStatusError(null);
                                setActionMessage(null);
                                setStatusTarget(item);
                              }}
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
                  );
                })
              )}
            </tbody>
          </table>
        </TableContainer>
      </Card>

      <ConfirmDialog
        open={statusTarget !== null}
        onClose={() => {
          if (statusSaving) return;
          setStatusTarget(null);
          setStatusError(null);
        }}
        onConfirm={() => void handleToggleStatus()}
        title={
          statusTarget
            ? `${statusTarget.is_active ? "Deactivate" : "Activate"} @${statusTarget.username}?`
            : "Update account status"
        }
        description={
          statusTarget?.is_active
            ? "They will not be able to sign in or use their account until reactivated. Their competition history is kept."
            : "They will be able to sign in and use their account again."
        }
        confirmLabel={statusTarget?.is_active ? "Deactivate account" : "Activate account"}
        variant={statusTarget?.is_active ? "danger" : "primary"}
        loading={statusSaving}
      >
        {statusError && <Alert variant="danger">{statusError}</Alert>}
      </ConfirmDialog>

      <ConfirmDialog
        open={roleTarget !== null}
        onClose={() => {
          if (roleSaving) return;
          setRoleTarget(null);
          setRoleError(null);
        }}
        onConfirm={() => void handleRoleChange()}
        title={roleTarget ? `Change role for @${roleTarget.user.username}?` : "Change account role"}
        description={
          roleTarget
            ? `Set the role to ${formatRoleLabel(roleTarget.role)}. Role changes take effect immediately and change what this account can access.`
            : undefined
        }
        confirmLabel={roleSaving ? "Updating..." : "Change role"}
        variant={
          roleTarget && roleTarget.user.role === "ADMIN" && roleTarget.role !== "ADMIN"
            ? "danger"
            : "primary"
        }
        loading={roleSaving}
      >
        {roleTarget && (
          <div className="space-y-3">
            {roleTarget.user.role === "ADMIN" && roleTarget.role !== "ADMIN" && (
              <Alert variant="warning">
                This removes administrator access from @{roleTarget.user.username}.
              </Alert>
            )}
            {roleTarget.role === "ADMIN" && roleTarget.user.role !== "ADMIN" && (
              <Alert variant="warning">
                Administrators can manage user roles and account status in addition to competition
                tools.
              </Alert>
            )}
            {roleError && <Alert variant="danger">{roleError}</Alert>}
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
