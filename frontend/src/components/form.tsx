"use client";

import React, { useId, useState } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronDown, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/cn";

const CONTROL_BASE =
  "w-full rounded-xl border bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 transition-colors " +
  "focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60";

const CONTROL_NORMAL =
  "border-line-strong focus:border-brand-500 focus-visible:border-brand-500 focus-visible:ring-focus/25";

const CONTROL_ERROR =
  "border-danger focus:border-danger focus-visible:border-danger focus-visible:ring-danger/25";

interface FieldExtras {
  /** Visible label. Pass `undefined` for a visually hidden/aria-label control. */
  label?: React.ReactNode;
  /** Validation message; when present the control gets aria-invalid and the error is announced. */
  error?: string | null;
  hint?: React.ReactNode;
  containerClassName?: string;
}

function useFieldIds(id: string | undefined, error: string | null | undefined, hint: React.ReactNode) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const errorId = `${fieldId}-error`;
  const hintId = `${fieldId}-hint`;
  const hasError = Boolean(error);
  const hasHint = Boolean(hint) && !hasError;
  const describedBy = hasError ? errorId : hasHint ? hintId : undefined;
  return { fieldId, errorId, hintId, hasError, hasHint, describedBy };
}

function FieldLabel({
  htmlFor,
  children,
  required,
}: {
  htmlFor: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-ink-secondary">
      {children}
      {required && (
        <span className="ml-0.5 text-danger" aria-hidden="true">
          *
        </span>
      )}
    </label>
  );
}

function FieldMessage({
  error,
  hint,
  errorId,
  hintId,
}: {
  error?: string | null;
  hint?: React.ReactNode;
  errorId: string;
  hintId: string;
}) {
  if (error) {
    return (
      <p id={errorId} role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-danger-fg">
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{error}</span>
      </p>
    );
  }
  if (hint) {
    return (
      <p id={hintId} className="mt-1.5 text-xs leading-relaxed text-ink-muted">
        {hint}
      </p>
    );
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/*  Input                                                                     */
/* -------------------------------------------------------------------------- */

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "className">,
    FieldExtras {
  /** Classes applied to the input element itself. */
  className?: string;
}

export function Input({
  label,
  error,
  hint,
  containerClassName,
  className,
  id,
  required,
  ...props
}: InputProps) {
  const { fieldId, errorId, hintId, hasError, hasHint, describedBy } = useFieldIds(id, error, hint);
  return (
    <div className={cn("w-full", containerClassName)}>
      {label !== undefined && (
        <FieldLabel htmlFor={fieldId} required={required}>
          {label}
        </FieldLabel>
      )}
      <input
        id={fieldId}
        required={required}
        aria-invalid={hasError || undefined}
        aria-describedby={describedBy}
        className={cn(CONTROL_BASE, hasError ? CONTROL_ERROR : CONTROL_NORMAL, className)}
        {...props}
      />
      <FieldMessage error={error} hint={hasHint ? hint : undefined} errorId={errorId} hintId={hintId} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Textarea                                                                  */
/* -------------------------------------------------------------------------- */

export interface TextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "className">,
    FieldExtras {
  className?: string;
}

export function Textarea({
  label,
  error,
  hint,
  containerClassName,
  className,
  id,
  required,
  rows = 4,
  ...props
}: TextareaProps) {
  const { fieldId, errorId, hintId, hasError, hasHint, describedBy } = useFieldIds(id, error, hint);
  return (
    <div className={cn("w-full", containerClassName)}>
      {label !== undefined && (
        <FieldLabel htmlFor={fieldId} required={required}>
          {label}
        </FieldLabel>
      )}
      <textarea
        id={fieldId}
        rows={rows}
        required={required}
        aria-invalid={hasError || undefined}
        aria-describedby={describedBy}
        className={cn(CONTROL_BASE, hasError ? CONTROL_ERROR : CONTROL_NORMAL, "resize-y", className)}
        {...props}
      />
      <FieldMessage error={error} hint={hasHint ? hint : undefined} errorId={errorId} hintId={hintId} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Select                                                                    */
/* -------------------------------------------------------------------------- */

export interface SelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "className">,
    FieldExtras {
  className?: string;
}

export function Select({
  label,
  error,
  hint,
  containerClassName,
  className,
  id,
  required,
  children,
  ...props
}: SelectProps) {
  const { fieldId, errorId, hintId, hasError, hasHint, describedBy } = useFieldIds(id, error, hint);
  return (
    <div className={cn("w-full", containerClassName)}>
      {label !== undefined && (
        <FieldLabel htmlFor={fieldId} required={required}>
          {label}
        </FieldLabel>
      )}
      <div className="relative">
        <select
          id={fieldId}
          required={required}
          aria-invalid={hasError || undefined}
          aria-describedby={describedBy}
          className={cn(CONTROL_BASE, hasError ? CONTROL_ERROR : CONTROL_NORMAL, "appearance-none pr-9", className)}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
          aria-hidden="true"
        />
      </div>
      <FieldMessage error={error} hint={hasHint ? hint : undefined} errorId={errorId} hintId={hintId} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  PasswordInput with show/hide toggle                                       */
/* -------------------------------------------------------------------------- */

export interface PasswordRequirement {
  label: string;
  met: boolean;
}

export interface PasswordInputProps extends Omit<InputProps, "type"> {
  /** Validation gates shown under the control (met = success, unmet = warning). */
  requirements?: PasswordRequirement[];
}

export function PasswordInput({
  label,
  error,
  hint,
  requirements,
  containerClassName,
  className,
  id,
  required,
  ...props
}: PasswordInputProps) {
  const { fieldId, errorId, hintId, hasError, hasHint, describedBy } = useFieldIds(id, error, hint);
  const [visible, setVisible] = useState(false);
  const requirementsId = `${fieldId}-requirements`;
  const ariaDescribedBy = [describedBy, requirements?.length ? requirementsId : null]
    .filter(Boolean)
    .join(" ") || undefined;
  return (
    <div className={cn("w-full", containerClassName)}>
      {label !== undefined && (
        <FieldLabel htmlFor={fieldId} required={required}>
          {label}
        </FieldLabel>
      )}
      <div className="relative">
        <input
          id={fieldId}
          type={visible ? "text" : "password"}
          required={required}
          aria-invalid={hasError || undefined}
          aria-describedby={ariaDescribedBy}
          className={cn(CONTROL_BASE, hasError ? CONTROL_ERROR : CONTROL_NORMAL, "pr-11", className)}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          aria-controls={fieldId}
          title={visible ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-xl text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
        >
          {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
      <FieldMessage error={error} hint={hasHint ? hint : undefined} errorId={errorId} hintId={hintId} />
      {requirements && requirements.length > 0 && (
        <ul id={requirementsId} className="mt-2 space-y-1" aria-label="Password requirements">
          {requirements.map((requirement) => {
            const Icon = requirement.met ? CheckCircle2 : AlertTriangle;
            return (
              <li
                key={requirement.label}
                className={cn(
                  "flex items-center gap-1.5 text-xs font-medium",
                  requirement.met ? "text-success-fg" : "text-warning-fg",
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {requirement.label}
                  <span className="sr-only">{requirement.met ? " — met" : " — not met"}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
