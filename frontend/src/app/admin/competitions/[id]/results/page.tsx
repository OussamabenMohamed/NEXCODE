"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  LoadingState,
  PageHeader,
  TableContainer,
} from "@/components/ui";
import { useTheme } from "@/components/theme-provider";
import { analyticsApi, ApiError, type CompetitionStats, type ResultsRow } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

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

function fmtSeconds(s: number | null): string {
  if (s == null) return "–";
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}

export default function ResultsPage() {
  const { id: competitionId } = useParams<{ id: string }>();
  const router = useRouter();
  const { theme } = useTheme();
  const { user, token, loading } = useAuth();
  const isStaff = user?.role === "ADMIN" || user?.role === "ORGANIZER";
  const [stats, setStats] = useState<CompetitionStats | null>(null);
  const [results, setResults] = useState<Awaited<ReturnType<typeof analyticsApi.results>> | null>(null);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setFetching(true);
    try {
      const [s, r] = await Promise.all([
        analyticsApi.stats(token, competitionId),
        analyticsApi.results(token, competitionId),
      ]);
      setStats(s);
      setResults(r);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load results.");
    } finally {
      setFetching(false);
    }
  }, [token, competitionId]);

  useEffect(() => {
    if (!loading && (!user || !isStaff)) router.replace(user ? "/dashboard" : "/login");
  }, [loading, user, isStaff, router]);
  useEffect(() => {
    if (token && isStaff) void load();
  }, [token, isStaff, load]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingState message="Checking permissions..." />
      </div>
    );
  }
  if (!user || !isStaff) return null;
  const c = SERIES[theme === "dark" ? "dark" : "light"];
  const chartData = (stats?.problems ?? []).map((p) => ({
    name: `P${p.position}`,
    title: p.title,
    Solved: p.solved,
    "Time up": p.expired,
  }));
  const verdictMax = Math.max(1, ...Object.values(stats?.submissions.by_verdict ?? {}));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        href="/admin/competitions"
        className="mb-4 inline-flex items-center gap-1.5 rounded-sm text-xs font-semibold text-brand-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to competitions
      </Link>
      <PageHeader
        className="mb-6"
        title={`Results${results ? ` for ${results.competition.title}` : ""}`}
        actions={
          <Button
            type="button"
            onClick={() =>
              token && analyticsApi.downloadCsv(token, competitionId).catch((e) => setError(e.message))
            }
          >
            <Download className="h-4 w-4" aria-hidden="true" /> Export CSV
          </Button>
        }
      />
      {error && (
        <Alert variant="danger" className="mb-4">
          {error}
        </Alert>
      )}

      {fetching && !stats && !results ? (
        <LoadingState message="Loading results..." />
      ) : stats ? (
        <>
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              ["Registered", stats.participants.registered],
              ["Started", stats.participants.started],
              ["Finished", stats.participants.finished],
              ["Submissions", stats.submissions.total],
            ].map(([label, value]) => (
              <Card key={label as string} padding="sm">
                <dt className="type-label">{label}</dt>
                <dd className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-ink">
                  {value}
                </dd>
              </Card>
            ))}
          </dl>

          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Card>
              <h2 className="type-card-title">Outcome per problem</h2>
              <p className="type-body-sm">Participants who solved it vs. whose 5 minutes ran out</p>
              <div className="mt-4 h-64">
                {chartData.length === 0 ? (
                  <EmptyState
                    title="No problem data yet"
                    description="Data appears once problems are added to the competition."
                    className="h-full"
                  />
                ) : (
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
                )}
              </div>
            </Card>

            <Card>
              <h2 className="type-card-title">Submissions by verdict</h2>
              <ul className="mt-4 space-y-2.5">
                {VERDICT_ORDER.filter((v) => stats.submissions.by_verdict[v]).map((v) => (
                  <li key={v}>
                    <div className="flex justify-between text-xs text-ink-secondary">
                      <span>{v.charAt(0) + v.slice(1).toLowerCase()}</span>
                      <span className="font-mono tabular-nums">{stats.submissions.by_verdict[v]}</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-surface-muted">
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
                {stats.submissions.total === 0 && (
                  <li className="type-body-sm">No submissions yet.</li>
                )}
              </ul>
            </Card>
          </div>

          <Card className="mt-6" padding="none">
            <TableContainer className="sm:mx-0 sm:px-0">
              <table className="w-full min-w-[640px] text-left text-sm">
                <caption className="px-5 pt-4 text-left type-card-title">Problem statistics</caption>
                <thead className="text-xs uppercase text-ink-muted">
                  <tr>
                    {[
                      "Problem",
                      "Opened",
                      "Tried",
                      "Solved",
                      "Time up",
                      "Submissions",
                      "Avg points",
                      "Avg solve time",
                    ].map((h) => (
                      <th key={h} scope="col" className="px-5 py-2.5 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums text-ink">
                  {stats.problems.map((p) => (
                    <tr key={p.position} className="border-t border-line">
                      <th scope="row" className="px-5 py-2.5 font-sans font-medium text-ink">
                        P{p.position} {p.title}
                      </th>
                      <td className="px-5 py-2.5">{p.opened}</td>
                      <td className="px-5 py-2.5">{p.attempted}</td>
                      <td className="px-5 py-2.5">{p.solved}</td>
                      <td className="px-5 py-2.5">{p.expired}</td>
                      <td className="px-5 py-2.5">{p.submissions}</td>
                      <td className="px-5 py-2.5">{p.average_points}</td>
                      <td className="px-5 py-2.5">{fmtSeconds(p.average_solve_seconds)}</td>
                    </tr>
                  ))}
                  {stats.problems.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-5 py-6">
                        <EmptyState title="No problems in this competition" />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </TableContainer>
          </Card>
        </>
      ) : null}

      {results && (
        <Card className="mt-6" padding="none">
          <TableContainer className="sm:mx-0 sm:px-0">
            <table className="w-full min-w-[720px] text-left text-sm">
              <caption className="px-5 pt-4 text-left type-card-title">Final standings</caption>
              <thead className="text-xs uppercase text-ink-muted">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-semibold">
                    Rank
                  </th>
                  <th scope="col" className="px-5 py-2.5 font-semibold">
                    Participant
                  </th>
                  <th scope="col" className="px-5 py-2.5 font-semibold">
                    University / class
                  </th>
                  {results.problems.map((p) => (
                    <th
                      key={p.id}
                      scope="col"
                      className="px-3 py-2.5 text-right font-semibold"
                      title={p.title}
                    >
                      P{p.position}
                    </th>
                  ))}
                  <th scope="col" className="px-5 py-2.5 text-right font-semibold">
                    Score
                  </th>
                </tr>
              </thead>
              <tbody>
                {results.rows.map((r: ResultsRow) => (
                  <tr key={r.username} className="border-t border-line">
                    <td className="px-5 py-2.5 font-mono font-bold tabular-nums text-ink">
                      {r.rank}
                    </td>
                    <td className="px-5 py-2.5">
                      <span className="font-medium text-ink">{r.full_name}</span>
                      <span className="block text-xs text-ink-muted">@{r.username}</span>
                    </td>
                    <td className="px-5 py-2.5 text-xs text-ink-secondary">
                      {r.university}, {r.class_name}
                    </td>
                    {r.problems.map((p, i) => (
                      <td key={i} className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">
                        {p.status === "SOLVED" ? (
                          <span className="text-ink">{p.points}</span>
                        ) : p.status === "EXPIRED" ? (
                          <span className="text-warning-fg" title="Time ran out">
                            time up
                          </span>
                        ) : (
                          <span className="text-ink-muted/60">–</span>
                        )}
                      </td>
                    ))}
                    <td className="px-5 py-2.5 text-right font-mono font-bold tabular-nums text-ink">
                      {r.total_score}
                    </td>
                  </tr>
                ))}
                {results.rows.length === 0 && (
                  <tr>
                    <td colSpan={4 + results.problems.length} className="px-5 py-6">
                      <EmptyState title="No one has started yet" />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </TableContainer>
        </Card>
      )}
    </div>
  );
}
