import React from "react";
import Link from "next/link";
import { ChevronRight, Eye, EyeOff } from "lucide-react";
import { Badge, Card, Skeleton, type BadgeVariant } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { CompetitionPublic, CompetitionStatus } from "@/types/competition";

export interface AdminBreadcrumbItem {
  label: React.ReactNode;
  href?: string;
}

/** Shared breadcrumb trail for staff console pages. */
export function AdminBreadcrumbs({
  items,
  className,
}: {
  items: AdminBreadcrumbItem[];
  className?: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className={cn("mb-4", className)}>
      <ol className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-ink-muted">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={index} className="flex min-w-0 items-center gap-1.5">
              {item.href && !isLast ? (
                <Link
                  href={item.href}
                  className="inline-flex items-center gap-1 rounded-sm text-brand-fg transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current={isLast ? "page" : undefined}
                  className={cn(
                    "truncate",
                    isLast ? "max-w-[16rem] font-semibold text-ink-secondary sm:max-w-xs" : "text-ink-muted",
                  )}
                >
                  {item.label}
                </span>
              )}
              {!isLast && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-muted/70" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export const ADMIN_COMPETITION_STATUS: Record<
  CompetitionStatus,
  { label: string; tone: BadgeVariant; summary: string }
> = {
  DRAFT: { label: "Draft", tone: "neutral", summary: "Hidden from participants" },
  PUBLISHED: { label: "Published", tone: "brand", summary: "Visible before the live session" },
  LIVE: { label: "Live now", tone: "success", summary: "Participants can start or resume" },
  ENDED: { label: "Ended", tone: "warning", summary: "Finished; structure is locked" },
};

/** Staff-facing lifecycle + visibility badges with clear draft/published/live/ended states. */
export function AdminCompetitionStatusBadges({
  competition,
  showVisibility = true,
  className,
}: {
  competition: Pick<CompetitionPublic, "status" | "is_published">;
  showVisibility?: boolean;
  className?: string;
}) {
  const statusMeta = ADMIN_COMPETITION_STATUS[competition.status];
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <Badge variant={statusMeta.tone} dot={competition.status === "LIVE"}>
        {statusMeta.label}
      </Badge>
      {showVisibility && (
        <Badge variant="neutral">
          {competition.is_published ? (
            <Eye className="h-3 w-3" aria-hidden="true" />
          ) : (
            <EyeOff className="h-3 w-3" aria-hidden="true" />
          )}
          {competition.is_published ? "Visible to participants" : "Hidden from participants"}
        </Badge>
      )}
    </div>
  );
}

export type AdminStatTone = "brand" | "success" | "warning" | "danger" | "neutral";

const STAT_TONE_CLASSES: Record<AdminStatTone, string> = {
  brand: "bg-brand-soft text-brand-fg",
  success: "bg-success-soft text-success-fg",
  warning: "bg-warning-soft text-warning-fg",
  danger: "bg-danger-soft text-danger-fg",
  neutral: "bg-surface-muted text-ink-secondary",
};

/** Shared compact metric card for admin overview surfaces. */
export function AdminStatCard({
  label,
  value,
  hint,
  icon,
  tone = "brand",
  loading = false,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: AdminStatTone;
  loading?: boolean;
  className?: string;
}) {
  return (
    <Card padding="sm" className={cn("min-w-0 p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <span className="type-label">{label}</span>
        {icon && (
          <span
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl",
              STAT_TONE_CLASSES[tone],
            )}
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
      </div>
      {loading ? (
        <div role="status" aria-label={`Loading ${label}`} className="mt-2 space-y-2">
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-3.5 w-32" />
        </div>
      ) : (
        <>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">{value}</p>
          {hint && <p className="mt-1 type-body-sm">{hint}</p>}
        </>
      )}
    </Card>
  );
}
