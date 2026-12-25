import Link from "next/link";
import { AlertCircle, CheckCircle2, Clock, Lock, Scale, Shield } from "lucide-react";
import { Alert, Badge, Card, PageHeader, buttonClasses } from "@/components/ui";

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
      <PageHeader
        className="mb-10"
        eyebrow={<Badge variant="brand">Official Format</Badge>}
        title="Competition Rules & Scoring"
        description="NEXCODE runs an individual, beginner-friendly coding competition. All timers, locks, and scores are strictly controlled by the backend server."
      />

      <div className="grid gap-6">
        <Card>
          <div className="flex items-start gap-3">
            <Clock className="mt-1 h-5 w-5 shrink-0 text-brand-fg" aria-hidden="true" />
            <div>
              <h2 className="type-section-title">1. Individual 90-Minute Duration</h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 type-body">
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
            <Lock className="mt-1 h-5 w-5 shrink-0 text-brand-fg" aria-hidden="true" />
            <div>
              <h2 className="type-section-title">2. Strict Sequential Problem Navigation</h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 type-body">
                <li>Problems appear one at a time in the exact order defined by the organizers.</li>
                <li>You cannot skip ahead to locked problems or return to previous problems.</li>
                <li>
                  The next problem unlocks immediately when your submission is{" "}
                  <strong className="text-success-fg">ACCEPTED</strong>, or when the current
                  problem&apos;s 5-minute timer expires.
                </li>
              </ul>
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-1 h-5 w-5 shrink-0 text-success-fg" aria-hidden="true" />
            <div className="w-full">
              <h2 className="type-section-title">3. Five-Minute Problem Scoring</h2>
              <p className="mt-2 type-body">
                The 5-minute clock starts on your first server-validated open of the problem and
                never resets. Points are awarded once for your first{" "}
                <strong className="text-ink">ACCEPTED</strong> submission using{" "}
                <code className="type-code rounded bg-surface-muted px-1.5 py-0.5 text-ink">
                  max(0, 500 - 100 * floor(elapsed_seconds / 60))
                </code>
                .
              </p>

              <div className="mt-4 overflow-hidden rounded-xl border border-line">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-surface-muted text-xs uppercase text-ink-muted">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-semibold">Elapsed Time</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Awarded Score</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {SCORING_ROWS.map(([window, pts, note]) => (
                        <tr key={window}>
                          <td className="px-4 py-2.5 font-mono text-ink-secondary">{window}</td>
                          <td className="px-4 py-2.5 font-semibold text-brand-fg">{pts}</td>
                          <td className="px-4 py-2.5 text-ink-muted">{note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <Alert variant="warning" className="mt-4">
                Wrong answers, timeouts, runtime errors, and compilation errors award zero points.
              </Alert>
            </div>
          </div>
        </Card>

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <div className="flex items-start gap-3">
              <Scale className="mt-1 h-5 w-5 shrink-0 text-brand-fg" aria-hidden="true" />
              <div>
                <h2 className="type-card-title">4. Leaderboard Tie-Breaking</h2>
                <p className="mt-2 type-body">
                  Participants are ranked by total score descending. If two participants have the
                  same total score, the participant who reached that final score earlier ranks
                  higher.
                </p>
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex items-start gap-3">
              <Shield className="mt-1 h-5 w-5 shrink-0 text-brand-fg" aria-hidden="true" />
              <div>
                <h2 className="type-card-title">5. Fair Play & Academic Integrity</h2>
                <p className="mt-2 type-body">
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
            <AlertCircle className="mt-1 h-5 w-5 shrink-0 text-danger-fg" aria-hidden="true" />
            <div>
              <h2 className="type-section-title">6. AI Watermarks, Copy/Paste, and Bans</h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 type-body">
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
                  <strong className="text-warning-fg">First detection:</strong> the submission is
                  refused and you receive warning 1 of 2. Remove the highlighted characters and
                  submit again.
                </li>
                <li>
                  <strong className="text-danger-fg">Second detection:</strong> you are automatically
                  banned from that competition. Your workspace closes and no further submissions
                  are accepted.
                </li>
              </ul>
              <Alert variant="danger" className="mt-4">
                AI-generated code is not allowed. Retype any code you want to use and remove all
                invisible characters before submitting.
              </Alert>
            </div>
          </div>
        </Card>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/register" className={buttonClasses({ size: "lg" })}>
            Register to Compete
          </Link>
          <Link href="/dashboard" className={buttonClasses({ variant: "secondary", size: "lg" })}>
            Go to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
