"use client";

import { useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/api";

export interface LeaderboardEntry {
  rank: number;
  username: string;
  total_score: number;
  solved_count: number;
}

interface Snapshot {
  type: "leaderboard";
  competition_id: string;
  seq: number;
  generated_at: string;
  entries: LeaderboardEntry[];
}

export type ConnectionStatus = "connecting" | "live" | "reconnecting" | "polling";

const WS_BASE = process.env.NEXT_PUBLIC_WS_BASE_URL || "ws://localhost:8000/ws";
const POLL_MS = 5000;
const MAX_BACKOFF_MS = 15000;

/**
 * Live standings over WebSocket with automatic reconnect (exponential backoff).
 * While the socket is down, the REST endpoint is polled so the table keeps updating.
 * Snapshots are applied only if their seq is not older than the last applied one,
 * so duplicate or out-of-order messages can't regress the table.
 */
export function useLiveLeaderboard(competitionId: string) {
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastSeq = useRef(-1);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let closed = false;
    let attempt = 0;
    let reconnectTimer: number | undefined;
    let pollTimer: number | undefined;
    lastSeq.current = -1;

    const apply = (snap: Snapshot) => {
      if (snap.seq < lastSeq.current) return;
      lastSeq.current = snap.seq;
      setEntries(snap.entries);
      setUpdatedAt(new Date());
      setError(null);
    };

    const poll = async () => {
      try {
        apply(await apiRequest<Snapshot>(`/competitions/${competitionId}/leaderboard`));
      } catch {
        setError("Standings couldn't be loaded. Retrying…");
      }
    };

    const startPolling = () => {
      if (pollTimer !== undefined) return;
      void poll();
      pollTimer = window.setInterval(poll, POLL_MS);
    };
    const stopPolling = () => {
      if (pollTimer !== undefined) window.clearInterval(pollTimer);
      pollTimer = undefined;
    };

    const connect = () => {
      if (closed) return;
      try {
        socket = new WebSocket(`${WS_BASE}/competitions/${competitionId}/leaderboard`);
      } catch {
        setStatus("polling");
        startPolling();
        return;
      }
      socket.onopen = () => {
        attempt = 0;
        setStatus("live");
        stopPolling();
      };
      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "leaderboard") apply(msg as Snapshot);
        } catch {
          /* ignore malformed frames */
        }
      };
      socket.onclose = (event) => {
        if (closed) return;
        if (event.code === 4404) {
          setError("This competition's standings aren't public.");
          return;
        }
        setStatus(attempt >= 2 ? "polling" : "reconnecting");
        startPolling();
        const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt++);
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    void poll(); // show something immediately, even before the socket opens
    connect();

    return () => {
      closed = true;
      stopPolling();
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [competitionId]);

  return { entries, status, updatedAt, error };
}
