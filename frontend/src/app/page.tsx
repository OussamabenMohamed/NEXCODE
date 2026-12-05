import Link from "next/link";
import {
  ArrowRight,
  Clock,
  Cpu,
  Lock,
  ShieldCheck,
  Terminal,
  Trophy,
  Zap,
} from "lucide-react";
import { Badge, Card } from "@/components/ui";

const SCORING_TIERS = [
  { window: "0:00 – 0:59", points: 500, pct: "100%", tone: "text-emerald-600 dark:text-emerald-400" },
  { window: "1:00 – 1:59", points: 400, pct: "80%", tone: "text-emerald-600 dark:text-emerald-400" },
  { window: "2:00 – 2:59", points: 300, pct: "60%", tone: "text-indigo-600 dark:text-indigo-400" },
  { window: "3:00 – 3:59", points: 200, pct: "40%", tone: "text-amber-600 dark:text-amber-400" },
  { window: "4:00 – 4:59", points: 100, pct: "20%", tone: "text-amber-600 dark:text-amber-400" },
  { window: "5:00+", points: 0, pct: "0% (Next unlocks)", tone: "text-slate-500 dark:text-slate-400" },
];

const LANGUAGES = ["Python", "C", "C++", "C#", "Java", "JavaScript", "Rust"];

const HIGHLIGHTS = [
  {
    icon: Clock,
    title: "90-Minute Individual Contest",
    body: "Each participant gets a server-authoritative 90-minute countdown that persists across refreshes and reconnects.",
  },
  {
    icon: Lock,
    title: "Sequential Problem Flow",
    body: "Problems unlock strictly in organizer order. Solve the current challenge or wait out its 5-minute window to advance.",
  },
  {
    icon: Zap,
    title: "5-Minute Dynamic Scoring",
    body: "Start at 500 points per problem and lose 100 points each completed minute. Fast, clean first-attempt solutions win.",
  },
  {
    icon: Cpu,
    title: "7 Sandboxed Languages",
    body: "Write in Python, C, C++, C#, Java, JavaScript, or Rust inside Monaco Editor with isolated Docker judge limits.",
  },
  {
    icon: Trophy,
    title: "Real-Time Leaderboard",
    body: "Live WebSocket rank updates with automatic polling fallback and deterministic timestamp tie-breaking.",
  },
  {
    icon: ShieldCheck,
    title: "Fair Play & Human Review",
    body: "Server-side scoring guards prevent duplicate points while integrity telemetry supports transparent organizer review.",
  },
];

export default function LandingPage() {
  return (
    <div className="bg-tech-grid">
      <section className="mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 lg:px-8 lg:pt-20">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <Badge variant="brand" className="mb-5">
              <Terminal className="h-3.5 w-3.5" />
              Individual University Coding Competition
            </Badge>
            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl lg:text-6xl">
              <span className="block">Challenge Your Mind.</span>
              <span className="block text-indigo-600 dark:text-indigo-400">
                Showcase Your Skills.
              </span>
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-slate-600 dark:text-slate-300">
              NEXCODE is a beginner-friendly university programming arena. Compete individually in a
              90-minute sprint where every unlocked problem starts at 500 points and decays every
              minute.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                href="/register"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 transition-all hover:bg-indigo-500"
              >
                Create Participant Account
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/rules"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                Read Competition Rules
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Supported languages:
              </span>
              {LANGUAGES.map((lang) => (
                <Badge key={lang} variant="neutral" className="font-mono">
                  {lang}
                </Badge>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <Card className="border-indigo-200/70 bg-white/95 p-6 shadow-xl dark:border-indigo-900/60 dark:bg-slate-900/95">
              <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    Scoring Schedule
                  </p>
                  <h2 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
                    5-Minute Problem Decay
                  </h2>
                </div>
                <Badge variant="success" className="tabular-nums">
                  Max 500 pts
                </Badge>
              </div>

              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {SCORING_TIERS.map((tier) => (
                  <div key={tier.window} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {tier.window}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{tier.pct}</span>
                    <span className={`font-mono font-bold tabular-nums ${tier.tone}`}>
                      {tier.points} pts
                    </span>
                  </div>
                ))}
              </div>

              <p className="mt-4 rounded-xl bg-slate-50 p-3 font-mono text-xs text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                score = max(0, 500 - 100 * floor(elapsed_seconds / 60))
              </p>
            </Card>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-2xl">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Built for reliable university contests
          </h2>
          <p className="mt-2 text-slate-600 dark:text-slate-400">
            Every timer, lock, verdict, and rank is enforced server-side with isolated execution.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.title} className="flex flex-col gap-3 hover:border-indigo-300 dark:hover:border-indigo-800">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{item.title}</h3>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {item.body}
                </p>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
