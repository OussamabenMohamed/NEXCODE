"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui";
import { useTheme } from "@/components/theme-provider";
import { analyticsApi, ApiError, type CompetitionStats, type ResultsRow } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

// Validated with the dataviz palette script (CVD-safe; light-mode orange relies on the table below for contrast relief).
const SERIES = {
  light: { solved: "#257de0", expired: "#f47230", grid: "#e2e8f0", axis: "#64748b" },
  dark: { solved: "#338ced", expired: "#e76624", grid: "#1e293b", axis: "#94a3b8" },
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
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [s, r] = await Promise.all([analyticsApi.stats(token, competitionId), analyticsApi.results(token, competitionId)]);
      setStats(s);
      setResults(r);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load results.");
    }
  }, [token, competitionId]);

  useEffect(() => {
    if (!loading && (!user || !isStaff)) router.replace(user ? "/dashboard" : "/login");
  }, [loading, user, isStaff, router]);
  useEffect(() => {
    if (token && isStaff) void load();
  }, [token, isStaff, load]);

  if (loading || !user || !isStaff) return null;
  const c = SERIES[theme === "dark" ? "dark" : "light"];
  const chartData = (stats?.problems ?? []).map((p) => ({ name: `P${p.position}`, title: p.title, Solved: p.solved, "Time up": p.expired }));
  const verdictMax = Math.max(1, ...Object.values(stats?.submissions.by_verdict ?? {}));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link href="/admin/competitions" className="text-sm font-medium text-indigo-600 dark:text-indigo-400">
        Back to competitions
      </Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Results{results ? ` for ${results.competition.title}` : ""}
        </h1>
        <button
          type="button"
          onClick={() => token && analyticsApi.downloadCsv(token, competitionId).catch((e) => setError(e.message))}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          <Download className="h-4 w-4" aria-hidden /> Export CSV
        </button>
      </div>
      {error && <p role="alert" className="mt-4 text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      {stats && (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              ["Registered", stats.participants.registered],
              ["Started", stats.participants.started],
              ["Finished", stats.participants.finished],
              ["Submissions", stats.submissions.total],
            ].map(([label, value]) => (
              <Card key={label as string} className="!p-4">
                <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
                <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{value}</dd>
              </Card>
            ))}
          </dl>

          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Card>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Outcome per problem</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Participants who solved it vs. whose 5 minutes ran out</p>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} barGap={2} margin={{ top: 18, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={c.grid} />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 12 }} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 12 }} />
                    <Tooltip
                      cursor={{ fill: theme === "dark" ? "rgba(148,163,184,0.08)" : "rgba(100,116,139,0.08)" }}
                      labelFormatter={(_l, payload) => (payload?.[0]?.payload as { title?: string })?.title ?? ""}
                      contentStyle={{ borderRadius: 12, fontSize: 12, background: theme === "dark" ? "#0f172a" : "#fff", borderColor: c.grid }}
                    />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(value) => <span style={{ color: c.axis }}>{value}</span>} />
                    <Bar dataKey="Solved" fill={c.solved} radius={[4, 4, 0, 0]} maxBarSize={28}>
                      <LabelList dataKey="Solved" position="top" fill={c.axis} fontSize={11} />
                    </Bar>
                    <Bar dataKey="Time up" fill={c.expired} radius={[4, 4, 0, 0]} maxBarSize={28}>
                      <LabelList dataKey="Time up" position="top" fill={c.axis} fontSize={11} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Submissions by verdict</h2>
              <ul className="mt-4 space-y-2.5">
                {VERDICT_ORDER.filter((v) => stats.submissions.by_verdict[v]).map((v) => (
                  <li key={v}>
                    <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                      <span>{v.charAt(0) + v.slice(1).toLowerCase()}</span>
                      <span className="font-mono tabular-nums">{stats.submissions.by_verdict[v]}</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className="h-2 rounded-full" style={{ width: `${(stats.submissions.by_verdict[v] / verdictMax) * 100}%`, background: c.solved }} />
                    </div>
                  </li>
                ))}
                {stats.submissions.total === 0 && <li className="text-sm text-slate-500">No submissions yet.</li>}
              </ul>
            </Card>
          </div>

          <Card className="mt-6 overflow-x-auto !p-0">
            <table className="w-full min-w-[640px] text-left text-sm">
              <caption className="px-5 pt-4 text-left text-sm font-semibold text-slate-900 dark:text-white">Problem statistics</caption>
              <thead className="text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  {["Problem", "Opened", "Tried", "Solved", "Time up", "Submissions", "Avg points", "Avg solve time"].map((h) => (
                    <th key={h} scope="col" className="px-5 py-2.5 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {stats.problems.map((p) => (
                  <tr key={p.position} className="border-t border-slate-100 dark:border-slate-800">
                    <th scope="row" className="px-5 py-2.5 font-sans font-medium">P{p.position} {p.title}</th>
                    <td className="px-5 py-2.5">{p.opened}</td>
                    <td className="px-5 py-2.5">{p.attempted}</td>
                    <td className="px-5 py-2.5">{p.solved}</td>
                    <td className="px-5 py-2.5">{p.expired}</td>
                    <td className="px-5 py-2.5">{p.submissions}</td>
                    <td className="px-5 py-2.5">{p.average_points}</td>
                    <td className="px-5 py-2.5">{fmtSeconds(p.average_solve_seconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}

      {results && (
        <Card className="mt-6 overflow-x-auto !p-0">
          <table className="w-full min-w-[720px] text-left text-sm">
            <caption className="px-5 pt-4 text-left text-sm font-semibold text-slate-900 dark:text-white">Final standings</caption>
            <thead className="text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th scope="col" className="px-5 py-2.5 font-medium">Rank</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Participant</th>
                <th scope="col" className="px-5 py-2.5 font-medium">University / class</th>
                {results.problems.map((p) => (
                  <th key={p.id} scope="col" className="px-3 py-2.5 text-right font-medium" title={p.title}>P{p.position}</th>
                ))}
                <th scope="col" className="px-5 py-2.5 text-right font-medium">Score</th>
              </tr>
            </thead>
            <tbody>
              {results.rows.map((r: ResultsRow) => (
                <tr key={r.username} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-5 py-2.5 font-mono font-bold tabular-nums text-slate-900 dark:text-white">{r.rank}</td>
                  <td className="px-5 py-2.5">
                    <span className="font-medium text-slate-900 dark:text-white">{r.full_name}</span>
                    <span className="block text-xs text-slate-500">@{r.username}</span>
                  </td>
                  <td className="px-5 py-2.5 text-xs text-slate-600 dark:text-slate-300">{r.university}, {r.class_name}</td>
                  {r.problems.map((p, i) => (
                    <td key={i} className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">
                      {p.status === "SOLVED" ? (
                        <span className="text-slate-900 dark:text-white">{p.points}</span>
                      ) : p.status === "EXPIRED" ? (
                        <span className="text-slate-400" title="Time ran out">time up</span>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600">–</span>
                      )}
                    </td>
                  ))}
                  <td className="px-5 py-2.5 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">{r.total_score}</td>
                </tr>
              ))}
              {results.rows.length === 0 && (
                <tr><td colSpan={4 + results.problems.length} className="px-5 py-6 text-sm text-slate-500">No one has started yet.</td></tr>
              )}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
