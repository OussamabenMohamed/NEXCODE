"use client";

import dynamic from "next/dynamic";
import React from "react";
import { useTheme } from "@/components/theme-provider";

// Monaco is served from /monaco/vs (copied from node_modules at install time),
// so the editor works without any CDN.
const MonacoEditor = dynamic(
  async () => {
    const mod = await import("@monaco-editor/react");
    mod.loader.config({ paths: { vs: "/monaco/vs" } });
    return mod.default;
  },
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center text-sm text-slate-500">Loading editor…</div>
    ),
  },
);

export function CodeEditor({
  language,
  value,
  onChange,
  readOnly = false,
}: {
  language: string;
  value: string;
  onChange: (next: string) => void;
  readOnly?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <MonacoEditor
      height="100%"
      language={language}
      value={value}
      theme={theme === "dark" ? "vs-dark" : "light"}
      onChange={(v) => onChange(v ?? "")}
      options={{
        readOnly,
        fontSize: 14,
        fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        automaticLayout: true,
        tabSize: 4,
        padding: { top: 12 },
        renderLineHighlight: "line",
      }}
    />
  );
}
