"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Code2 } from "lucide-react";

const footerLinkClasses =
  "rounded-sm transition-colors hover:text-brand-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas";

/** The full-screen competition workspace owns the whole viewport, so it omits the site footer. */
export function Footer() {
  const pathname = usePathname();
  if (pathname && /^\/competition\/[^/]+\/?$/.test(pathname)) return null;

  return (
    <footer className="border-t border-line bg-surface/70 py-8">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-sm text-ink-muted sm:flex-row sm:px-6 lg:px-8">
        <div className="flex items-center gap-2">
          <Code2 className="h-4 w-4 text-brand-fg" aria-hidden="true" />
          <span className="font-semibold text-ink">NEXCODE</span>
          <span>— University Coding Competition Platform</span>
        </div>
        <div className="flex items-center gap-5">
          <Link href="/rules" className={footerLinkClasses}>
            Competition Rules
          </Link>
          <Link href="/register" className={footerLinkClasses}>
            Register
          </Link>
          <Link href="/login" className={footerLinkClasses}>
            Sign in
          </Link>
        </div>
      </div>
    </footer>
  );
}
