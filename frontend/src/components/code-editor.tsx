"use client";

import dynamic from "next/dynamic";
import React from "react";
import type { OnMount } from "@monaco-editor/react";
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
  onMount,
}: {
  language: string;
  value: string;
  onChange: (next: string) => void;
  readOnly?: boolean;
  onMount?: OnMount;
}) {
  const { theme } = useTheme();
  return (
    <MonacoEditor
      height="100%"
      language={language}
      value={value}
      theme={theme === "dark" ? "vs-dark" : "light"}
      onChange={(v) => onChange(v ?? "")}
      onMount={onMount}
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
        // Make invisible / look-alike characters (often copied from AI chats) visible in the code.
        unicodeHighlight: { invisibleCharacters: true, ambiguousCharacters: true, nonBasicASCII: false },
      }}
    />
  );
}
