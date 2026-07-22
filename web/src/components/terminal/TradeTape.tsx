"use client";

import type { TradeMsg } from "@/lib/feed-types";
import { fmtPrice } from "@/lib/format";

/** Rolling print tape, newest first. */
export function TradeTape({ trades }: { trades: TradeMsg[] }) {
  return (
    <div className="panel flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-edge px-4 py-2">
        <span className="text-xs uppercase tracking-widest text-fog">Tape</span>
        <span className="text-[10px] text-mist">all symbols</span>
      </div>
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 py-1">
        {trades.length === 0 && (
          <div className="flex h-full items-center justify-center text-xs text-mist">awaiting prints…</div>
        )}
        {trades.map((t) => (
          <div
            key={t.seq ?? `${t.symbol}-${t.ts}-${t.price}-${t.size}`}
            className="animate-tape-in flex items-center justify-between gap-2 border-b border-edge/40 py-1 text-[11px] tabular-nums"
          >
            <span className="w-8 font-display font-semibold text-ink/90">{t.symbol}</span>
            <span className={t.side === "buy" ? "text-quill" : "text-ember"}>
              {t.side === "buy" ? "▲" : "▼"} {fmtPrice(t.symbol, t.price)}
            </span>
            <span className="w-10 text-right text-fog">{t.size}</span>
            <span className="w-14 text-right text-mist">
              {new Date(t.ts).toLocaleTimeString("en-US", { hour12: false })}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
