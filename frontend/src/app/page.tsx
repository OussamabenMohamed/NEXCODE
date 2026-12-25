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
import { Badge, Card, buttonClasses } from "@/components/ui";

const SCORING_TIERS = [
  { window: "0:00 – 0:59", points: 500, pct: "100%", tone: "text-success-fg" },
  { window: "1:00 – 1:59", points: 400, pct: "80%", tone: "text-success-fg" },
  { window: "2:00 – 2:59", points: 300, pct: "60%", tone: "text-brand-fg" },
  { window: "3:00 – 3:59", points: 200, pct: "40%", tone: "text-warning-fg" },
  { window: "4:00 – 4:59", points: 100, pct: "20%", tone: "text-warning-fg" },
  { window: "5:00+", points: 0, pct: "0% (Next unlocks)", tone: "text-ink-muted" },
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
              <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
              Individual University Coding Competition
            </Badge>
            <h1 className="type-display">
              <span className="block">Challenge Your Mind.</span>
              <span className="block text-brand-fg">Showcase Your Skills.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-secondary">
              NEXCODE is a beginner-friendly university programming arena. Compete individually in a
              90-minute sprint where every unlocked problem starts at 500 points and decays every
              minute.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link href="/register" className={buttonClasses({ size: "lg", className: "px-6" })}>
                Create Participant Account
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/rules"
                className={buttonClasses({ variant: "secondary", size: "lg", className: "px-6" })}
              >
                Read Competition Rules
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-2">
              <span className="type-label">Supported languages:</span>
              {LANGUAGES.map((lang) => (
                <Badge key={lang} variant="neutral" className="font-mono">
                  {lang}
                </Badge>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <Card padding="md" className="border-brand-soft-border bg-surface/95 shadow-xl backdrop-blur">
              <div className="flex items-center justify-between border-b border-line pb-4">
                <div>
                  <p className="type-label text-brand-fg">Scoring Schedule</p>
                  <h2 className="mt-0.5 type-section-title">5-Minute Problem Decay</h2>
                </div>
                <Badge variant="success" className="tabular-nums">
                  Max 500 pts
                </Badge>
              </div>

              <div className="mt-4 divide-y divide-line">
                {SCORING_TIERS.map((tier) => (
                  <div key={tier.window} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="font-mono text-ink-secondary">{tier.window}</span>
                    <span className="type-body-sm">{tier.pct}</span>
                    <span className={`font-mono font-bold tabular-nums ${tier.tone}`}>
                      {tier.points} pts
                    </span>
                  </div>
                ))}
              </div>

              <p className="type-code mt-4 rounded-xl bg-surface-muted p-3 text-ink-secondary">
                score = max(0, 500 - 100 * floor(elapsed_seconds / 60))
              </p>
            </Card>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-2xl">
          <h2 className="type-page-title">Built for reliable university contests</h2>
          <p className="mt-2 type-body">
            Every timer, lock, verdict, and rank is enforced server-side with isolated execution.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.title} className="flex flex-col gap-3 hover:border-brand-soft-border">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand-fg">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="type-card-title">{item.title}</h3>
                <p className="type-body">{item.body}</p>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
