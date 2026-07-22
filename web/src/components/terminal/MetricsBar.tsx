"use client";

import { useEffect, useState } from "react";
import type { StatsMsg } from "@/lib/feed-types";
import { fmtMicros, fmtUptime, fmtCompact } from "@/lib/format";
import type { FeedStatus } from "./useFeed";

function Pill({ label, live }: { label: string; live: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] uppercase tracking-widest ${
        live ? "border-quill/40 text-quill" : "border-ember/50 text-ember"
      }`}
    >
      <span className={`inline-block size-1.5 rounded-full ${live ? "bg-quill" : "bg-ember"} animate-pulse-dot`} />
      {label}
    </span>
  );
}

function Metric({ label, value, accent }: { label: string; value: string; accent?: "quill" | "amber" | "ice" }) {
  const color = accent === "quill" ? "text-quill" : accent === "amber" ? "text-amber" : accent === "ice" ? "text-ice" : "text-ink";
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="truncate text-[9px] uppercase tracking-[0.18em] text-mist">{label}</span>
      <span className={`font-display truncate text-base font-semibold tabular-nums ${color}`}>{value}</span>
    </div>
  );
}

/**
 * Engine telemetry strip. Listens on the SSE bridge (Redis -> route handler),
 * a separate path from the terminal's WebSocket firehose on purpose: if one
 * transport degrades, the other keeps reporting.
 */
export function MetricsBar({ wsStatus, symbol }: { wsStatus: FeedStatus; symbol: string }) {
  const [stats, setStats] = useState<StatsMsg | null>(null);
  const [sseLive, setSseLive] = useState(false);

  useEffect(() => {
    const es = new EventSource("/api/stream/metrics");
    es.addEventListener("stats", (ev) => {
      setSseLive(true);
      try {
        setStats(JSON.parse((ev as MessageEvent).data) as StatsMsg);
      } catch {
        // ignore malformed frames
      }
    });
    es.onerror = () => setSseLive(false);
    return () => es.close();
  }, []);

  const sym = stats?.symbols.find((s) => s.symbol === symbol);

  return (
    <div className="panel flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-3">
      <div className="flex items-center gap-2">
        <Pill label="ws" live={wsStatus === "live"} />
        <Pill label="sse" live={sseLive} />
      </div>
      <Metric label="msgs / s" value={stats ? fmtCompact(stats.msgsPerSec) : "—"} accent="quill" />
      <Metric label="trades / s" value={stats ? stats.tradesPerSec.toFixed(1) : "—"} />
      <Metric label="t2q p50" value={stats ? fmtMicros(stats.tickToQuoteP50Us) : "—"} accent="ice" />
      <Metric label="t2q p99" value={stats ? fmtMicros(stats.tickToQuoteP99Us) : "—"} accent="amber" />
      <Metric label={`${symbol} σ (ann.)`} value={sym ? `${sym.realizedVol.toFixed(1)}%` : "—"} />
      <Metric
        label={`${symbol} ofi`}
        value={sym ? sym.ofi.toFixed(3) : "—"}
        accent={sym && sym.ofi >= 0 ? "quill" : undefined}
      />
      <Metric label="uptime" value={stats ? fmtUptime(stats.uptimeSec) : "—"} />
    </div>
  );
}
