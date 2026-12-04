import Link from "next/link";
import { Code2 } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white/70 py-8 dark:border-slate-800 dark:bg-slate-950/70">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-sm text-slate-600 dark:text-slate-400 sm:flex-row sm:px-6 lg:px-8">
        <div className="flex items-center gap-2">
          <Code2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span className="font-semibold text-slate-800 dark:text-slate-200">NEXCODE</span>
          <span>— University Coding Competition Platform</span>
        </div>
        <div className="flex items-center gap-5">
          <Link href="/rules" className="hover:text-indigo-600 dark:hover:text-indigo-400">
            Competition Rules
          </Link>
          <Link href="/register" className="hover:text-indigo-600 dark:hover:text-indigo-400">
            Register
          </Link>
          <Link href="/login" className="hover:text-indigo-600 dark:hover:text-indigo-400">
            Sign in
          </Link>
        </div>
      </div>
    </footer>
  );
}
