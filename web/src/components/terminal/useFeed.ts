"use client";

import { useEffect, useRef, useState } from "react";
import type { BookMsg, FeedMsg, StatsMsg, TradeMsg } from "@/lib/feed-types";

export type FeedStatus = "connecting" | "live" | "down";

const MAX_TAPE = 48;

/**
 * WebSocket firehose client. Book updates land in a ref and are flushed to
 * React state at animation-frame rate — we render at frame rate, not at
 * wire rate, so bursts never pile up render work.
 */
export function useFeed(wsUrl: string) {
  const [status, setStatus] = useState<FeedStatus>("connecting");
  const [books, setBooks] = useState<Record<string, BookMsg>>({});
  const [trades, setTrades] = useState<TradeMsg[]>([]);
  const [wireStats, setWireStats] = useState<StatsMsg | null>(null);

  const pendingBooks = useRef<Record<string, BookMsg>>({});
  const dirty = useRef(false);
  const seq = useRef(0);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let raf = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const flush = () => {
      if (dirty.current) {
        dirty.current = false;
        setBooks((prev) => ({ ...prev, ...pendingBooks.current }));
        pendingBooks.current = {};
      }
      raf = requestAnimationFrame(flush);
    };
    raf = requestAnimationFrame(flush);

    const connect = () => {
      if (disposed) return;
      setStatus("connecting");
      ws = new WebSocket(wsUrl);

      ws.onopen = () => setStatus("live");
      ws.onmessage = (ev) => {
        let msg: FeedMsg;
        try {
          msg = JSON.parse(ev.data as string) as FeedMsg;
        } catch {
          return;
        }
        if (msg.type === "book") {
          pendingBooks.current[msg.symbol] = msg;
          dirty.current = true;
        } else if (msg.type === "trade") {
          const withSeq = { ...msg, seq: ++seq.current };
          setTrades((prev) => [withSeq, ...prev].slice(0, MAX_TAPE));
        } else if (msg.type === "stats") {
          setWireStats(msg);
        }
      };
      ws.onclose = () => {
        if (disposed) return;
        setStatus("down");
        retryTimer = setTimeout(connect, 2000);
      };
      ws.onerror = () => ws?.close();
    };

    connect();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      clearTimeout(retryTimer);
      if (ws) {
        // Closing a CONNECTING socket logs a browser warning; defer to open.
        if (ws.readyState === WebSocket.CONNECTING) {
          const socket = ws;
          socket.onmessage = null;
          socket.onopen = () => socket.close();
        } else {
          ws.close();
        }
      }
    };
  }, [wsUrl]);

  return { status, books, trades, wireStats };
}
