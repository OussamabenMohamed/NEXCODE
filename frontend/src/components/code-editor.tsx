"use client";

import dynamic from "next/dynamic";
import React from "react";
import type { OnMount } from "@monaco-editor/react";
import { useTheme } from "@/components/theme-provider";
import { Spinner } from "@/components/ui";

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
      <div
        role="status"
        aria-live="polite"
        className="flex h-full min-h-[240px] items-center justify-center gap-2.5 text-sm text-ink-muted"
      >
        <Spinner size="sm" label="Loading editor" decorative />
        <span>Loading editor…</span>
      </div>
    ),
  },
);

export function CodeEditor({
  language,
  value,
  onChange,
  readOnly = false,
  disableClipboard = false,
  onMount,
}: {
  language: string;
  value: string;
  onChange: (next: string) => void;
  readOnly?: boolean;
  /** Contest participants cannot copy, cut, paste, or drag text in or out of the editor. */
  disableClipboard?: boolean;
  onMount?: OnMount;
}) {
  const { theme } = useTheme();

  const handleMount: OnMount = (editor, monaco) => {
    if (disableClipboard) {
      const node = editor.getDomNode();
      const block = (event: Event) => {
        event.preventDefault();
        event.stopPropagation();
      };
      node?.addEventListener("copy", block, true);
      node?.addEventListener("cut", block, true);
      node?.addEventListener("paste", block, true);

      const noop = () => undefined;
      for (const key of [monaco.KeyCode.KeyC, monaco.KeyCode.KeyV, monaco.KeyCode.KeyX]) {
        editor.addCommand(monaco.KeyMod.CtrlCmd | key, noop);
      }
      editor.updateOptions({ contextmenu: false, dragAndDrop: false, pasteAs: { enabled: false } });
    }
    onMount?.(editor, monaco);
  };

  return (
    <MonacoEditor
      height="100%"
      language={language}
      value={value}
      theme={theme === "dark" ? "vs-dark" : "light"}
      onChange={(v) => onChange(v ?? "")}
      onMount={handleMount}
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
        contextmenu: !disableClipboard,
        dragAndDrop: !disableClipboard,
        pasteAs: { enabled: !disableClipboard },
        // Make invisible / look-alike characters (often copied from AI chats) visible in the code.
        unicodeHighlight: { invisibleCharacters: true, ambiguousCharacters: true, nonBasicASCII: false },
      }}
    />
  );
}
