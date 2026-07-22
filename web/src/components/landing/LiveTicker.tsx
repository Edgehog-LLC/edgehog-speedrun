"use client";

import { useEffect, useState } from "react";
import type { StatsMsg } from "@/lib/feed-types";
import { fmtPrice, fmtPct, fmtMicros } from "@/lib/format";

/**
 * Public live strip on the landing page, fed by the SSE metrics bridge.
 * Doubles as a smoke test: if this is moving, Redis + the feed engine
 * and the SSE hop are all healthy.
 */
export function LiveTicker() {
  const [stats, setStats] = useState<StatsMsg | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const es = new EventSource("/api/stream/metrics");
    es.addEventListener("stats", (ev) => {
      setConnected(true);
      try {
        setStats(JSON.parse((ev as MessageEvent).data) as StatsMsg);
      } catch {
        // ignore malformed frames
      }
    });
    es.onerror = () => setConnected(false);
    return () => es.close();
  }, []);

  if (!stats) {
    return (
      <div className="panel flex h-14 items-center justify-center gap-3 overflow-hidden text-sm text-mist">
        <span className="inline-block size-2 rounded-full bg-amber animate-pulse-dot" />
        awaiting feed…
      </div>
    );
  }

  const items = stats.symbols.map((s) => (
    <span key={s.symbol} className="mx-6 inline-flex items-baseline gap-2 whitespace-nowrap">
      <span className="font-display font-semibold text-ink">{s.symbol}</span>
      <span className="text-ink/90 tabular-nums">{fmtPrice(s.symbol, s.mid)}</span>
      <span className={`tabular-nums text-xs ${s.changePct >= 0 ? "text-quill" : "text-ember"}`}>
        {fmtPct(s.changePct)}
      </span>
      <span className="text-xs text-mist tabular-nums">σ {s.realizedVol.toFixed(1)}%</span>
    </span>
  ));

  return (
    <div className="panel flex h-14 items-center overflow-hidden">
      <div className="flex shrink-0 items-center gap-2 border-r border-edge px-4 text-xs text-fog">
        <span className={`inline-block size-2 rounded-full ${connected ? "bg-quill" : "bg-ember"} animate-pulse-dot`} />
        <span className="tabular-nums">{Math.round(stats.msgsPerSec)} msg/s</span>
        <span className="hidden text-mist sm:inline tabular-nums">p99 {fmtMicros(stats.tickToQuoteP99Us)}</span>
      </div>
      <div className="relative flex-1 overflow-hidden">
        <div className="animate-marquee inline-block whitespace-nowrap py-2 will-change-transform">
          {items}
          {items}
        </div>
      </div>
    </div>
  );
}
