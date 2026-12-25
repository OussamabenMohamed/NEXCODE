import Link from "next/link";
import { AlertCircle, CheckCircle2, Clock, Lock, Scale, Shield } from "lucide-react";
import { Badge, Card } from "@/components/ui";

const SCORING_ROWS = [
  ["0:00 – 0:59", "500 points", "First minute bonus"],
  ["1:00 – 1:59", "400 points", "-100 points"],
  ["2:00 – 2:59", "300 points", "-200 points"],
  ["3:00 – 3:59", "200 points", "-300 points"],
  ["4:00 – 4:59", "100 points", "-400 points"],
  ["5:00 or more", "0 points", "Next problem unlocks automatically"],
];

export default function RulesPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-10">
        <Badge variant="brand" className="mb-3">
          Official Format
        </Badge>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
          Competition Rules & Scoring
        </h1>
        <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
          NEXCODE runs an individual, beginner-friendly coding competition. All timers, locks, and
          scores are strictly controlled by the backend server.
        </p>
      </div>

      <div className="grid gap-6">
        <Card>
          <div className="flex items-start gap-3">
            <Clock className="mt-1 h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                1. Individual 90-Minute Duration
              </h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-600 dark:text-slate-300">
                <li>Participation is strictly individual — no teams or external collaboration.</li>
                <li>
                  Each participant receives an independent 90-minute server-controlled countdown once
                  they start the competition.
                </li>
                <li>
                  The global 90-minute clock keeps running regardless of browser refreshes, logouts,
                  or network reconnects.
                </li>
              </ul>
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-start gap-3">
            <Lock className="mt-1 h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                2. Strict Sequential Problem Navigation
              </h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-600 dark:text-slate-300">
                <li>Problems appear one at a time in the exact order defined by the organizers.</li>
                <li>You cannot skip ahead to locked problems or return to previous problems.</li>
                <li>
                  The next problem unlocks immediately when your submission is{" "}
                  <strong className="text-emerald-600 dark:text-emerald-400">ACCEPTED</strong>, or
                  when the current problem&apos;s 5-minute timer expires.
                </li>
              </ul>
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-1 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="w-full">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                3. Five-Minute Problem Scoring
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                The 5-minute clock starts on your first server-validated open of the problem and
                never resets. Points are awarded once for your first{" "}
                <strong>ACCEPTED</strong> submission using{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs dark:bg-slate-800">
                  max(0, 500 - 100 * floor(elapsed_seconds / 60))
                </code>
                .
              </p>

              <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Elapsed Time</th>
                      <th className="px-4 py-3">Awarded Score</th>
                      <th className="px-4 py-3">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {SCORING_ROWS.map(([window, pts, note]) => (
                      <tr key={window}>
                        <td className="px-4 py-2.5 font-mono text-slate-800 dark:text-slate-200">
                          {window}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-indigo-600 dark:text-indigo-400">
                          {pts}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">{note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Wrong answers, timeouts, runtime errors, and compilation errors award zero points.
                </span>
              </div>
            </div>
          </div>
        </Card>

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <div className="flex items-start gap-3">
              <Scale className="mt-1 h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  4. Leaderboard Tie-Breaking
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  Participants are ranked by total score descending. If two participants have the
                  same total score, the participant who reached that final score earlier ranks
                  higher.
                </p>
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex items-start gap-3">
              <Shield className="mt-1 h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  5. Fair Play & Academic Integrity
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  Tab switches, focus loss, fullscreen exits, and code-similarity signals are
                  recorded as advisory indicators for organizer review. AI watermark detections are
                  different: they follow the two-strike policy described in section 6.
                </p>
              </div>
            </div>
          </Card>
        </div>

        <Card>
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-1 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                6. AI Watermarks, Copy/Paste, and Bans
              </h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-600 dark:text-slate-300">
                <li>
                  Copy, cut, and paste are disabled in the participant code editor. Organizers and
                  administrators keep clipboard access while testing competitions.
                </li>
                <li>
                  Every submission is scanned for invisible AI watermark characters, such as
                  zero-width spaces, narrow no-break spaces, and bidirectional control characters.
                  These usually appear when code is copied from AI chat tools or web pages.
                </li>
                <li>
                  <strong className="text-amber-700 dark:text-amber-300">First detection:</strong>{" "}
                  the submission is refused and you receive warning 1 of 2. Remove the highlighted
                  characters and submit again.
                </li>
                <li>
                  <strong className="text-rose-600 dark:text-rose-400">Second detection:</strong>{" "}
                  you are automatically banned from that competition. Your workspace closes and no
                  further submissions are accepted.
                </li>
              </ul>
              <div className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  AI-generated code is not allowed. Retype any code you want to use and remove all
                  invisible characters before submitting.
                </span>
              </div>
            </div>
          </div>
        </Card>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            href="/register"
            className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            Register to Compete
          </Link>
          <Link
            href="/dashboard"
            className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Go to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
