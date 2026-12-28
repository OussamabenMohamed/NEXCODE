import React from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/cn";

/* -------------------------------------------------------------------------- */
/*  Badge                                                                     */
/* -------------------------------------------------------------------------- */

export type BadgeVariant = "neutral" | "brand" | "success" | "warning" | "danger";

const BADGE_VARIANTS: Record<BadgeVariant, string> = {
  neutral: "border-line bg-surface-muted text-ink-secondary",
  brand: "border-brand-soft-border bg-brand-soft text-brand-fg",
  success: "border-success-border bg-success-soft text-success-fg",
  warning: "border-warning-border bg-warning-soft text-warning-fg",
  danger: "border-danger-border bg-danger-soft text-danger-fg",
};

export function Badge({
  children,
  variant = "neutral",
  dot = false,
  className = "",
}: {
  children: React.ReactNode;
  variant?: BadgeVariant;
  /** Adds a small status dot before the label. */
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium",
        BADGE_VARIANTS[variant],
        className,
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  Card                                                                      */
/* -------------------------------------------------------------------------- */

type CardPadding = "none" | "sm" | "md" | "lg";
type CardTone = "default" | "muted" | "brand";

const CARD_PADDING: Record<CardPadding, string> = {
  none: "",
  sm: "p-4",
  md: "p-6",
  lg: "p-6 sm:p-8",
};

const CARD_TONES: Record<CardTone, string> = {
  default: "bg-surface",
  muted: "bg-surface-muted",
  brand: "border-brand-soft-border bg-brand-soft/50",
};

export function Card({
  children,
  className = "",
  padding = "md",
  tone = "default",
}: {
  children: React.ReactNode;
  className?: string;
  padding?: CardPadding;
  tone?: CardTone;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-line shadow-card transition-colors",
        CARD_TONES[tone],
        CARD_PADDING[padding],
        className,
      )}
    >
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Spinner / loading states                                                  */
/* -------------------------------------------------------------------------- */

const SPINNER_SIZES = {
  sm: "h-4 w-4",
  md: "h-5 w-5",
  lg: "h-8 w-8",
} as const;

export function Spinner({
  size = "md",
  label = "Loading…",
  decorative = false,
  className,
}: {
  size?: keyof typeof SPINNER_SIZES;
  /** Screen-reader loading label. Set `decorative` for spinners inside labelled controls. */
  label?: string;
  decorative?: boolean;
  className?: string;
}) {
  const icon = (
    <Loader2
      className={cn("animate-spin motion-reduce:animate-none", SPINNER_SIZES[size], className)}
      aria-hidden="true"
    />
  );

  if (decorative) return icon;

  return (
    <span role="status" aria-live="polite" className="inline-flex items-center gap-2">
      {icon}
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function Skeleton({
  className,
  rounded = "rounded-lg",
}: {
  className?: string;
  rounded?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("block animate-pulse bg-surface-muted motion-reduce:animate-none", rounded, className)}
    />
  );
}

/** Accessible page-section loading state: spinner + visible and announced message. */
export function LoadingState({
  message = "Loading…",
  className,
  card = true,
}: {
  message?: string;
  className?: string;
  card?: boolean;
}) {
  const content = (
    <div role="status" aria-live="polite" className="flex items-center justify-center gap-3 py-10 text-sm text-ink-muted">
      <Spinner size="md" decorative />
      <span>{message}</span>
    </div>
  );

  if (!card) return <div className={className}>{content}</div>;
  return <Card className={className}>{content}</Card>;
}

/* -------------------------------------------------------------------------- */
/*  Button                                                                    */
/* -------------------------------------------------------------------------- */

export type ButtonVariant = "primary" | "secondary" | "ghost" | "success" | "danger" | "dangerSoft" | "brandSoft";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

const BUTTON_BASE =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-xl font-semibold transition-colors " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas " +
  "disabled:cursor-not-allowed disabled:opacity-60";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-brand-600 text-white shadow-sm hover:bg-brand-500",
  secondary:
    "border border-line-strong bg-surface text-ink hover:border-ink-muted/50 hover:bg-surface-muted",
  ghost: "text-ink-secondary hover:bg-surface-muted hover:text-ink",
  success: "bg-emerald-600 text-white shadow-sm hover:bg-emerald-500",
  danger: "bg-rose-600 text-white shadow-sm hover:bg-rose-500",
  dangerSoft: "border border-danger-border bg-danger-soft text-danger-fg hover:border-danger/60",
  brandSoft: "bg-brand-soft text-brand-fg hover:bg-brand-soft-border/60",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-4 py-2 text-sm",
  lg: "px-5 py-3 text-sm",
  icon: "h-9 w-9 text-sm",
};

/** Shared class builder so `next/link` can look like a button without duplicating classes. */
export function buttonClasses({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
} = {}): string {
  return cn(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], fullWidth && "w-full", className);
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  fullWidth = false,
  disabled,
  className,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, fullWidth, className })}
      {...props}
    >
      {loading && <Spinner size="sm" decorative />}
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/*  Alert                                                                     */
/* -------------------------------------------------------------------------- */

export type AlertVariant = "info" | "success" | "warning" | "danger";

const ALERT_STYLES: Record<AlertVariant, { box: string; icon: React.ReactNode }> = {
  info: {
    box: "border-brand-soft-border bg-brand-soft text-brand-fg",
    icon: <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />,
  },
  success: {
    box: "border-success-border bg-success-soft text-success-fg",
    icon: <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />,
  },
  warning: {
    box: "border-warning-border bg-warning-soft text-warning-fg",
    icon: <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />,
  },
  danger: {
    box: "border-danger-border bg-danger-soft text-danger-fg",
    icon: <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />,
  },
};

export function Alert({
  variant = "info",
  children,
  className,
  role,
  title,
}: {
  variant?: AlertVariant;
  children: React.ReactNode;
  className?: string;
  role?: "alert" | "status";
  title?: React.ReactNode;
}) {
  const style = ALERT_STYLES[variant];
  const resolvedRole = role ?? (variant === "danger" || variant === "warning" ? "alert" : "status");
  return (
    <div
      role={resolvedRole}
      className={cn("flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm", style.box, className)}
    >
      {style.icon}
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        <div className={cn(title ? "mt-0.5" : false, "break-words")}>{children}</div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Empty state                                                               */
/* -------------------------------------------------------------------------- */

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-4 py-10 text-center", className)}>
      {icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-surface-muted text-ink-muted">
          {icon}
        </div>
      )}
      <p className="type-card-title">{title}</p>
      {description && <p className="mt-1 max-w-md type-body-sm">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Page header                                                               */
/* -------------------------------------------------------------------------- */

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-8 flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0 max-w-3xl">
        {eyebrow && <div className="mb-2 flex flex-wrap items-center gap-2">{eyebrow}</div>}
        <h1 className="type-page-title">{title}</h1>
        {description && <p className="mt-1.5 type-body">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Table wrapper                                                             */
/* -------------------------------------------------------------------------- */

export function TableContainer({
  children,
  className,
  ariaLabel,
  bleed = true,
}: {
  children: React.ReactNode;
  className?: string;
  /** When provided, the scroll container becomes a labelled keyboard-focusable region. */
  ariaLabel?: string;
  /** Bleed edge-to-edge on small screens inside padded cards. Disable inside unpadded cards. */
  bleed?: boolean;
}) {
  return (
    <div
      role={ariaLabel ? "region" : undefined}
      aria-label={ariaLabel}
      tabIndex={ariaLabel ? 0 : undefined}
      className={cn(
        "relative overflow-x-auto",
        bleed && "-mx-6 px-6 sm:mx-0 sm:px-0",
        ariaLabel &&
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
        className,
      )}
    >
      <div className="min-w-full">{children}</div>
    </div>
  );
}
