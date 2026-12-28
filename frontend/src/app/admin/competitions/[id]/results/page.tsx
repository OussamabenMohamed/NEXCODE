"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Play,
  RefreshCw,
  Send,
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
  TableContainer,
} from "@/components/ui";
import { Input, Select } from "@/components/form";
import { AdminBreadcrumbs, AdminStatCard } from "@/components/admin-chrome";
import { useTheme } from "@/components/theme-provider";
import { analyticsApi, ApiError, type CompetitionStats } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/cn";

// Validated with the dataviz palette script (CVD-safe; light-mode orange relies on the table below for contrast relief).
const SERIES = {
  light: {
    solved: "#257de0",
    expired: "#f47230",
    grid: "#e2e8f0",
    axis: "#64748b",
    surface: "#ffffff",
    border: "#e2e8f0",
    text: "#0f172a",
  },
  dark: {
    solved: "#338ced",
    expired: "#e76624",
    grid: "#1e293b",
    axis: "#94a3b8",
    surface: "#0f172a",
    border: "#1e293b",
    text: "#f8fafc",
  },
};

const VERDICT_ORDER = [
  "ACCEPTED",
  "WRONG ANSWER",
  "COMPILATION ERROR",
  "RUNTIME ERROR",
  "TIME LIMIT EXCEEDED",
  "MEMORY LIMIT EXCEEDED",
  "SYSTEM ERROR",
];

type ResultsData = Awaited<ReturnType<typeof analyticsApi.results>>;
type OutcomeFilter = "ANY" | "SOLVED" | "EXPIRED" | "UNLOCKED" | "LOCKED";

const OUTCOME_OPTIONS: Array<{ value: Exclude<OutcomeFilter, "ANY">; label: string }> = [
  { value: "SOLVED", label: "Solved" },
  { value: "EXPIRED", label: "Time up" },
  { value: "UNLOCKED", label: "Opened (in progress)" },
  { value: "LOCKED", label: "Not reached" },
];

function fmtSeconds(s: number | null): string {
  if (s == null) return "–";
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}

function formatVerdict(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function ResultsPage() {
  const { id: competitionId } = useParams<{ id: string }>();
  const router = useRouter();
  const { theme } = useTheme();
  const { user, token, loading } = useAuth();
  const isStaff = user?.role === "ADMIN" || user?.role === "ORGANIZER";

  const [stats, setStats] = useState<CompetitionStats | null>(null);
  const [results, setResults] = useState<ResultsData | null>(null);
  const [fetching, setFetching] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [problemFilter, setProblemFilter] = useState<string>("ALL");
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>("ANY");

  const loadSeq = useRef(0);
  const noticeTimer = useRef<number | null>(null);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimer.current = null;
    }, 4000);
  }, []);

  useEffect(
    () => () => {
      if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    },
    [],
  );

  const load = useCallback(
    async (silent = false) => {
      if (!token) return;
      const seq = ++loadSeq.current;
      if (silent) setRefreshing(true);
      else setFetching(true);
      setLoadError(null);
      try {
        const [s, r] = await Promise.all([
          analyticsApi.stats(token, competitionId),
          analyticsApi.results(token, competitionId),
        ]);
        if (seq !== loadSeq.current) return;
        setStats(s);
        setResults(r);
        setLoaded(true);
      } catch (err) {
        if (seq !== loadSeq.current) return;
        setLoadError(
          err instanceof ApiError ? err.message : "Could not load results.",
        );
      } finally {
        if (seq === loadSeq.current) {
          setFetching(false);
          setRefreshing(false);
        }
      }
    },
    [token, competitionId],
  );

  useEffect(() => {
    if (!loading && (!user || !isStaff)) router.replace(user ? "/dashboard" : "/login");
  }, [loading, user, isStaff, router]);

  useEffect(() => {
    if (token && isStaff) void load();
  }, [token, isStaff, load]);

  useEffect(() => {
    if (results && problemFilter !== "ALL" && !results.problems.some((p) => p.id === problemFilter)) {
      setProblemFilter("ALL");
      setOutcomeFilter("ANY");
    }
  }, [results, problemFilter]);

  const handleExport = async () => {
    if (!token || exporting) return;
    setExporting(true);
    setExportError(null);
    setNotice(null);
    try {
      await analyticsApi.downloadCsv(token, competitionId);
      showNotice("CSV export downloaded.");
    } catch (err) {
      setExportError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "The CSV couldn't be generated.",
      );
    } finally {
      setExporting(false);
    }
  };

  const resetFilters = () => {
    setQuery("");
    setProblemFilter("ALL");
    setOutcomeFilter("ANY");
  };

  const selectedProblemIndex = useMemo(() => {
    if (!results || problemFilter === "ALL") return -1;
    return results.problems.findIndex((p) => p.id === problemFilter);
  }, [results, problemFilter]);

  const filteredRows = useMemo(() => {
    if (!results) return [];
    const q = query.trim().toLowerCase();
    return results.rows.filter((row) => {
      if (q) {
        const haystack = [
          row.full_name,
          row.username,
          row.email,
          row.university,
          row.class_name,
        ];
        if (!haystack.some((value) => (value ?? "").toLowerCase().includes(q))) {
          return false;
        }
      }
      if (selectedProblemIndex >= 0 && outcomeFilter !== "ANY") {
        const status = row.problems[selectedProblemIndex]?.status;
        if (status !== outcomeFilter) return false;
      }
      return true;
    });
  }, [results, query, selectedProblemIndex, outcomeFilter]);

  if (loading || !user || !isStaff) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingState message={loading ? "Checking permissions..." : "Redirecting..."} />
      </div>
    );
  }

  const c = SERIES[theme === "dark" ? "dark" : "light"];
  const chartData = (stats?.problems ?? []).map((p) => ({
    name: `P${p.position}`,
    title: p.title,
    Solved: p.solved,
    "Time up": p.expired,
  }));
  const verdictMax = Math.max(1, ...Object.values(stats?.submissions.by_verdict ?? {}));
  const filtersActive = Boolean(
    query.trim() || problemFilter !== "ALL" || outcomeFilter !== "ANY",
  );
  const registered = stats?.participants.registered ?? 0;
  const started = stats?.participants.started ?? 0;
  const finished = stats?.participants.finished ?? 0;
  const totalSubmissions = stats?.submissions.total ?? 0;
  const startedPercent = registered > 0 ? Math.round((started / registered) * 100) : null;
  const finishedPercent = started > 0 ? Math.round((finished / started) * 100) : null;
  const acceptedCount = stats?.submissions.by_verdict.ACCEPTED ?? 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <AdminBreadcrumbs
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Competitions", href: "/admin/competitions" },
          ...(results
            ? [
                {
                  label: results.competition.title,
                  href: `/admin/competitions/${competitionId}/problems`,
                },
              ]
            : []),
          { label: "Results" },
        ]}
      />
      <PageHeader
        className="mb-6"
        eyebrow={
          results && (
            <Badge variant="brand">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Final standings
            </Badge>
          )
        }
        title={`Results${results ? ` for ${results.competition.title}` : ""}`}
        description="Participation, problem statistics, and final standings from the leaderboard."
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              loading={refreshing}
              disabled={fetching || refreshing}
              onClick={() => void load(true)}
            >
              {!refreshing && <RefreshCw className="h-4 w-4" aria-hidden="true" />}
              Refresh
            </Button>
            <Button
              type="button"
              loading={exporting}
              disabled={exporting || !token}
              onClick={() => void handleExport()}
            >
              {!exporting && <Download className="h-4 w-4" aria-hidden="true" />}
              {exporting ? "Exporting..." : "Export CSV"}
            </Button>
          </>
        }
      />

      {notice && (
        <Alert variant="success" className="mb-4">
          {notice}
        </Alert>
      )}
      {exportError && (
        <Alert variant="danger" className="mb-4" title="Could not export CSV">
          {exportError}
        </Alert>
      )}
      {loadError && loaded && (
        <Alert variant="danger" className="mb-4" title="Could not refresh results">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{loadError}</span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={refreshing}
              onClick={() => void load(true)}
            >
              Retry
            </Button>
          </div>
        </Alert>
      )}

      {fetching && !loaded ? (
        <LoadingState message="Loading results..." />
      ) : !loaded && loadError ? (
        <Card>
          <EmptyState
            icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />}
            title="Could not load results"
            description={loadError}
            action={
              <Button
                type="button"
                variant="secondary"
                loading={fetching}
                onClick={() => void load()}
              >
                Retry
              </Button>
            }
          />
        </Card>
      ) : stats && results ? (
        <>
          <section aria-labelledby="results-overview-heading">
            <h2 id="results-overview-heading" className="sr-only">
              Participation overview
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <AdminStatCard
                label="Registered"
                value={registered}
                hint={
                  registered === 0
                    ? "No registrations yet"
                    : started > 0
                      ? `${started} started (${startedPercent}%)`
                      : "No one has started yet"
                }
                icon={<Users className="h-4 w-4" />}
                tone="brand"
              />
              <AdminStatCard
                label="Started"
                value={started}
                hint={
                  started === 0
                    ? "Waiting for the first start"
                    : `${registered - started} not started`
                }
                icon={<Play className="h-4 w-4" />}
                tone="warning"
              />
              <AdminStatCard
                label="Finished"
                value={finished}
                hint={
                  finished === 0
                    ? "No completed sessions yet"
                    : `${finishedPercent}% of started sessions`
                }
                icon={<CheckCircle2 className="h-4 w-4" />}
                tone="success"
              />
              <AdminStatCard
                label="Submissions"
                value={totalSubmissions}
                hint={
                  totalSubmissions === 0
                    ? "No submissions yet"
                    : `${acceptedCount} accepted`
                }
                icon={<Send className="h-4 w-4" />}
                tone="neutral"
              />
            </div>
          </section>

          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Card>
              <h2 className="type-card-title">Outcome per problem</h2>
              <p className="type-body-sm">Participants who solved it vs. whose 5 minutes ran out</p>
              <div className="mt-4 h-64">
                {chartData.length === 0 ? (
                  <EmptyState
                    title="No problem data yet"
                    description="Data appears once problems are published in the competition."
                    className="h-full"
                  />
                ) : (
                  <div
                    role="img"
                    aria-label="Bar chart comparing solved and time-up participants per problem. Full numbers are listed in the Problem statistics table."
                    className="h-full"
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={chartData}
                        barGap={2}
                        margin={{ top: 18, right: 8, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid vertical={false} stroke={c.grid} />
                        <XAxis
                          dataKey="name"
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: c.axis, fontSize: 12 }}
                        />
                        <YAxis
                          allowDecimals={false}
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: c.axis, fontSize: 12 }}
                        />
                        <Tooltip
                          cursor={{
                            fill:
                              theme === "dark"
                                ? "rgba(148,163,184,0.08)"
                                : "rgba(100,116,139,0.08)",
                          }}
                          labelFormatter={(_l, payload) =>
                            (payload?.[0]?.payload as { title?: string })?.title ?? ""
                          }
                          contentStyle={{
                            borderRadius: 12,
                            fontSize: 12,
                            background: c.surface,
                            borderColor: c.border,
                            color: c.text,
                          }}
                        />
                        <Legend
                          iconType="circle"
                          wrapperStyle={{ fontSize: 12 }}
                          formatter={(value) => <span style={{ color: c.axis }}>{value}</span>}
                        />
                        <Bar dataKey="Solved" fill={c.solved} radius={[4, 4, 0, 0]} maxBarSize={28}>
                          <LabelList dataKey="Solved" position="top" fill={c.axis} fontSize={11} />
                        </Bar>
                        <Bar dataKey="Time up" fill={c.expired} radius={[4, 4, 0, 0]} maxBarSize={28}>
                          <LabelList dataKey="Time up" position="top" fill={c.axis} fontSize={11} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </Card>

            <Card>
              <h2 className="type-card-title">Submissions by verdict</h2>
              {stats.submissions.total === 0 ? (
                <EmptyState
                  title="No submissions yet"
                  description="Verdict counts appear once participants start submitting."
                  className="py-8"
                />
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {VERDICT_ORDER.filter((v) => stats.submissions.by_verdict[v]).map((v) => (
                    <li key={v}>
                      <div className="flex justify-between gap-3 text-xs text-ink-secondary">
                        <span>{formatVerdict(v)}</span>
                        <span className="font-mono tabular-nums">
                          {stats.submissions.by_verdict[v]}
                        </span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-surface-muted" aria-hidden="true">
                        <div
                          className="h-2 rounded-full"
                          style={{
                            width: `${(stats.submissions.by_verdict[v] / verdictMax) * 100}%`,
                            background: c.solved,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card className="mt-6" padding="none">
            <div className="border-b border-line px-5 py-4">
              <h2 className="type-card-title">Problem statistics</h2>
              <p className="mt-0.5 type-body-sm">
                Opened and attempted counts are per problem; averages come from solved participants.
              </p>
            </div>
            <TableContainer ariaLabel="Problem statistics" bleed={false}>
              <table className="w-full min-w-[720px] text-left text-sm">
                <caption className="sr-only">Problem statistics</caption>
                <thead className="text-xs uppercase text-ink-muted">
                  <tr>
                    {[
                      ["Problem", "text-left"],
                      ["Opened", "text-right"],
                      ["Tried", "text-right"],
                      ["Solved", "text-right"],
                      ["Time up", "text-right"],
                      ["Submissions", "text-right"],
                      ["Avg points", "text-right"],
                      ["Avg solve time", "text-right"],
                    ].map(([label, alignment]) => (
                      <th
                        key={label}
                        scope="col"
                        className={cn(
                          "px-5 py-2.5 font-semibold first:text-left",
                          alignment,
                        )}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums text-ink">
                  {stats.problems.map((p) => (
                    <tr key={p.position} className="border-t border-line">
                      <th scope="row" className="px-5 py-2.5 text-left font-sans font-medium text-ink">
                        <span className="font-mono text-xs text-ink-muted">P{p.position}</span>{" "}
                        {p.title}
                      </th>
                      <td className="px-5 py-2.5 text-right">{p.opened}</td>
                      <td className="px-5 py-2.5 text-right">{p.attempted}</td>
                      <td className="px-5 py-2.5 text-right font-semibold text-success-fg">
                        {p.solved}
                      </td>
                      <td className="px-5 py-2.5 text-right text-warning-fg">{p.expired}</td>
                      <td className="px-5 py-2.5 text-right">{p.submissions}</td>
                      <td className="px-5 py-2.5 text-right">{p.average_points}</td>
                      <td className="px-5 py-2.5 text-right">{fmtSeconds(p.average_solve_seconds)}</td>
                    </tr>
                  ))}
                  {stats.problems.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-5 py-6">
                        <EmptyState
                          title="No published problems in this competition"
                          description="Problem statistics appear once problems are published."
                        />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </TableContainer>
          </Card>

          <Card className="mt-6" padding="none">
            <div className="border-b border-line px-5 py-4">
              <h2 className="type-card-title">Final standings</h2>
              <p className="mt-0.5 type-body-sm">
                Ranked leaderboard rows. Per-problem cells show awarded points when solved, or
                the status recorded for that problem.
              </p>
            </div>

            <div className="border-b border-line px-5 py-4">
              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,220px)_minmax(0,220px)_auto] md:items-end">
                <Input
                  id="results-participant-search"
                  type="search"
                  label="Search participants"
                  placeholder="Name, username, email, university, or class"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <Select
                  id="results-problem-filter"
                  label="Problem"
                  value={problemFilter}
                  disabled={results.problems.length === 0}
                  onChange={(e) => {
                    setProblemFilter(e.target.value);
                    if (e.target.value === "ALL") setOutcomeFilter("ANY");
                  }}
                >
                  <option value="ALL">All problems</option>
                  {results.problems.map((p) => (
                    <option key={p.id} value={p.id}>
                      P{p.position} — {p.title}
                    </option>
                  ))}
                </Select>
                <Select
                  id="results-outcome-filter"
                  label="Outcome for problem"
                  value={problemFilter === "ALL" ? "ANY" : outcomeFilter}
                  disabled={problemFilter === "ALL"}
                  onChange={(e) => setOutcomeFilter(e.target.value as OutcomeFilter)}
                >
                  <option value="ANY">Any outcome</option>
                  {OUTCOME_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!filtersActive}
                  onClick={resetFilters}
                  className="md:mb-0.5"
                >
                  Clear filters
                </Button>
              </div>
              <p className="mt-3 text-xs text-ink-muted" aria-live="polite">
                {fetching
                  ? "Loading results..."
                  : filtersActive
                    ? `Showing ${filteredRows.length} of ${results.rows.length} participant${results.rows.length === 1 ? "" : "s"} matching the filters.`
                    : `Showing ${filteredRows.length} participant${filteredRows.length === 1 ? "" : "s"}.`}
              </p>
            </div>

            <TableContainer ariaLabel="Final standings" bleed={false}>
              <table className="w-full min-w-[860px] text-left text-sm">
                <caption className="sr-only">Final standings</caption>
                <thead className="text-xs uppercase text-ink-muted">
                  <tr>
                    <th scope="col" className="px-5 py-2.5 text-left font-semibold">
                      Rank
                    </th>
                    <th scope="col" className="px-5 py-2.5 text-left font-semibold">
                      Participant
                    </th>
                    <th scope="col" className="px-5 py-2.5 text-left font-semibold">
                      University / class
                    </th>
                    {results.problems.map((p, index) => (
                      <th
                        key={p.id}
                        scope="col"
                        title={p.title}
                        className={cn(
                          "px-3 py-2.5 text-right font-semibold",
                          index === selectedProblemIndex && "bg-brand-soft/70 text-brand-fg",
                        )}
                      >
                        P{p.position}
                        <span className="sr-only"> {p.title}</span>
                      </th>
                    ))}
                    <th scope="col" className="px-5 py-2.5 text-right font-semibold">
                      Solved
                    </th>
                    <th scope="col" className="px-5 py-2.5 text-right font-semibold">
                      Score
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((r) => (
                    <tr key={r.username} className="border-t border-line align-top">
                      <td className="px-5 py-3 font-mono font-bold tabular-nums text-ink">
                        {r.rank}
                      </td>
                      <td className="px-5 py-3">
                        <div className="font-medium text-ink">{r.full_name}</div>
                        <div className="break-all text-xs text-ink-muted">@{r.username}</div>
                      </td>
                      <td className="px-5 py-3 text-xs text-ink-secondary">
                        <div className="break-words">{r.university || "—"}</div>
                        <div className="text-ink-muted">{r.class_name || "—"}</div>
                      </td>
                      {r.problems.map((p, index) => (
                        <td
                          key={index}
                          className={cn(
                            "px-3 py-3 text-right font-mono text-xs tabular-nums",
                            index === selectedProblemIndex && "bg-brand-soft/30",
                          )}
                        >
                          {p.status === "SOLVED" ? (
                            <span
                              className="font-semibold text-success-fg"
                              title={`Solved — ${p.points} points`}
                            >
                              {p.points}
                              <span className="ml-0.5 font-sans text-[10px] font-medium text-success-fg/80">
                                pts
                              </span>
                              <span className="sr-only"> points, solved</span>
                            </span>
                          ) : p.status === "EXPIRED" ? (
                            <Badge variant="warning" className="px-2 py-0 text-[11px]">
                              Time up
                            </Badge>
                          ) : p.status === "UNLOCKED" ? (
                            <span className="text-brand-fg" title="Opened, not yet solved">
                              Opened
                            </span>
                          ) : (
                            <span className="text-ink-muted" title="Not reached">
                              —<span className="sr-only">Not reached</span>
                            </span>
                          )}
                        </td>
                      ))}
                      <td className="px-5 py-3 text-right font-mono text-xs tabular-nums text-ink-secondary">
                        {results.problems.length > 0
                          ? `${r.solved_count}/${results.problems.length}`
                          : r.solved_count}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-bold tabular-nums text-ink">
                        {r.total_score}
                      </td>
                    </tr>
                  ))}
                  {filteredRows.length === 0 && (
                    <tr>
                      <td colSpan={5 + results.problems.length} className="px-5 py-6">
                        {results.rows.length === 0 ? (
                          <EmptyState
                            icon={<Users className="h-5 w-5" aria-hidden="true" />}
                            title="No one has started yet"
                            description="Standings appear after participants start and solve problems."
                          />
                        ) : (
                          <EmptyState
                            title="No matching participants"
                            description="Try a different search term or problem outcome filter."
                            action={
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={resetFilters}
                              >
                                Clear filters
                              </Button>
                            }
                          />
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </TableContainer>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-[11px] text-ink-muted">
              <span>
                <span className="font-semibold text-success-fg">Points</span> = solved
              </span>
              <span>
                <Badge variant="warning" className="px-2 py-0 text-[10px]">
                  Time up
                </Badge>{" "}
                = problem timer expired
              </span>
              <span>Opened = started but not solved</span>
              <span>— = not reached</span>
            </div>
          </Card>
        </>
      ) : (
        <LoadingState message="Loading results..." />
      )}
    </div>
  );
}
