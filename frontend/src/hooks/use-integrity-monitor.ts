"use client";

import { useCallback, useEffect, useRef } from "react";
import { API_BASE_URL } from "@/lib/api";

export type ClientEventType =
  | "TAB_HIDDEN"
  | "WINDOW_BLUR"
  | "FULLSCREEN_EXIT"
  | "EXTERNAL_PASTE"
  | "EXTERNAL_PASTE_BLOCKED";

interface ClientEvent {
  type: ClientEventType;
  problem_id?: string;
  duration_ms?: number;
  chars?: number;
}

const FLUSH_MS = 5000;
const DEVICE_KEY = "nexcode-device-id";

function deviceId(): string {
  try {
    let id = window.localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`).replace(/[^A-Za-z0-9-]/g, "");
      window.localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return "storage-unavailable";
  }
}

/**
 * Records integrity signals while a participant works: tab switches, window focus
 * loss, fullscreen exits, and (via `report`) pastes from outside the editor.
 * Events are batched and sent with keepalive so they survive page unloads.
 * Only event types, durations and paste sizes are sent, never pasted text.
 */
export function useIntegrityMonitor({
  competitionId,
  token,
  problemId,
  active,
}: {
  competitionId: string;
  token: string | null;
  problemId?: string;
  active: boolean;
}) {
  const queue = useRef<ClientEvent[]>([]);
  const problemRef = useRef(problemId);
  problemRef.current = problemId;

  const flush = useCallback(() => {
    if (!token || queue.current.length === 0) return;
    const events = queue.current.splice(0, 50);
    void fetch(`${API_BASE_URL}/competitions/${competitionId}/integrity-events`, {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ device_id: deviceId(), events }),
    }).catch(() => {
      queue.current.unshift(...events); // retry on the next flush
    });
  }, [competitionId, token]);

  const report = useCallback((event: ClientEvent) => {
    queue.current.push({ ...event, problem_id: event.problem_id ?? problemRef.current });
  }, []);

  useEffect(() => {
    if (!active) return;
    // Register the device once per session even without events (multi-account check).
    if (token) {
      void fetch(`${API_BASE_URL}/competitions/${competitionId}/integrity-events`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ device_id: deviceId(), events: [] }),
      }).catch(() => undefined);
    }

    let hiddenSince: number | null = null;
    let lastBlur = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenSince = Date.now();
      } else if (hiddenSince !== null) {
        report({ type: "TAB_HIDDEN", duration_ms: Date.now() - hiddenSince });
        hiddenSince = null;
      }
    };
    const onBlur = () => {
      // A tab switch also blurs the window; count it once, as TAB_HIDDEN.
      window.setTimeout(() => {
        if (document.visibilityState === "visible" && Date.now() - lastBlur > 2000) {
          lastBlur = Date.now();
          report({ type: "WINDOW_BLUR" });
        }
      }, 150);
    };
    const onFullscreen = () => {
      if (!document.fullscreenElement) report({ type: "FULLSCREEN_EXIT" });
    };
    const onHide = () => flush();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    document.addEventListener("fullscreenchange", onFullscreen);
    window.addEventListener("pagehide", onHide);
    const timer = window.setInterval(flush, FLUSH_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("fullscreenchange", onFullscreen);
      window.removeEventListener("pagehide", onHide);
      window.clearInterval(timer);
      flush();
    };
  }, [active, competitionId, token, flush, report]);

  return { report };
}
