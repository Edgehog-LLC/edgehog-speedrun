"use client";

import { useMemo, useState } from "react";
import type { BookMsg, StatsMsg } from "@/lib/feed-types";
import { formatPrice, fmtPct } from "@/lib/format";
import { useFeed } from "./useFeed";
import { OrderBook } from "./OrderBook";
import { MidChart } from "./MidChart";
import { TradeTape } from "./TradeTape";
import { MetricsBar } from "./MetricsBar";

interface Props {
  wsUrl: string;
  initialBooks: Record<string, BookMsg>;
  snapshotError: string | null;
}

export function TerminalClient({ wsUrl, initialBooks, snapshotError }: Props) {
  const { status, books, trades, wireStats } = useFeed(wsUrl);
  const merged = useMemo(() => ({ ...initialBooks, ...books }), [initialBooks, books]);

  const symbols = useMemo(() => {
    const fromStats = wireStats?.symbols.map((s) => s.symbol) ?? [];
    const fromBooks = Object.keys(merged);
    return [...new Set([...fromStats, ...fromBooks])].sort();
  }, [wireStats, merged]);

  const [selected, setSelected] = useState("ES");
  const active = symbols.includes(selected) ? selected : (symbols[0] ?? "ES");
  const activeBook = merged[active] ?? null;

  return (
    <main className="mx-auto flex max-w-[1600px] flex-col gap-3 p-4">
      {snapshotError && (
        <div className="rounded border border-amber/40 bg-amber/10 px-4 py-2.5 text-xs text-amber">
          gRPC snapshot from the feed engine failed ({snapshotError}) — rendering from the live stream only.
        </div>
      )}

      <MetricsBar wsStatus={status} symbol={active} />

      <SymbolStrip symbols={symbols} active={active} onSelect={setSelected} stats={wireStats} />

      <div className="grid min-h-[560px] flex-1 grid-cols-1 gap-3 lg:grid-cols-12 lg:[&>*]:h-[calc(100dvh-16.5rem)] lg:[&>*]:min-h-[480px]">
        <div className="lg:col-span-3">
          <OrderBook book={activeBook} />
        </div>
        <div className="lg:col-span-6">
          <MidChart book={activeBook} trades={trades} symbol={active} />
        </div>
        <div className="lg:col-span-3">
          <TradeTape trades={trades} />
        </div>
      </div>
    </main>
  );
}

function SymbolStrip({
  symbols,
  active,
  onSelect,
  stats,
}: {
  symbols: string[];
  active: string;
  onSelect: (s: string) => void;
  stats: StatsMsg | null;
}) {
  if (symbols.length === 0) {
    return (
      <div className="panel flex items-center gap-2 px-4 py-3 text-xs text-mist">
        <span className="inline-block size-2 rounded-full bg-amber animate-pulse-dot" />
        no symbols yet — waiting on the feed link…
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {symbols.map((sym) => {
        const s = stats?.symbols.find((x) => x.symbol === sym);
        const isActive = sym === active;
        return (
          <button
            key={sym}
            type="button"
            onClick={() => onSelect(sym)}
            className={`panel flex items-baseline gap-3 px-4 py-2 text-left transition-colors ${
              isActive ? "border-quill/50 bg-quill/5" : "hover:border-edge-bright"
            }`}
          >
            <span className={`font-display text-sm font-bold ${isActive ? "text-quill" : "text-ink"}`}>{sym}</span>
            {s ? (
              <>
                <span className="text-xs tabular-nums text-ink/90">{formatPrice(sym, s.mid)}</span>
                <span className={`text-[10px] tabular-nums ${s.changePct >= 0 ? "text-quill" : "text-ember"}`}>
                  {fmtPct(s.changePct)}
                </span>
              </>
            ) : (
              <span className="text-[10px] text-mist">—</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
