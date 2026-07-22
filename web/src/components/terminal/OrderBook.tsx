"use client";

import { useEffect, useRef } from "react";
import type { BookMsg } from "@/lib/feed-types";
import { fmtPrice } from "@/lib/format";

const BID = "#36f8a5";
const ASK = "#ff5d6c";

/**
 * Canvas depth ladder: asks stacked above bids, size bars with cumulative
 * depth overlay. Repaints on each flushed book frame.
 */
export function OrderBook({ book }: { book: BookMsg | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !book) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const { clientWidth: w, clientHeight: h } = canvas;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const levels = Math.min(book.bids.length, book.asks.length);
    const rowH = h / (levels * 2 + 1); // +1 for the spread gap row
    const maxSize = Math.max(...book.bids.map((l) => l.size), ...book.asks.map((l) => l.size), 1);

    let cumBid = 0;
    let cumAsk = 0;
    const totalBid = book.bids.reduce((a, l) => a + l.size, 0);
    const totalAsk = book.asks.reduce((a, l) => a + l.size, 0);
    const maxCum = Math.max(totalBid, totalAsk, 1);

    ctx.font = "10px var(--font-jetbrains-mono), monospace";
    ctx.textBaseline = "middle";

    // asks: worst at top, best just above the spread row
    for (let i = 0; i < levels; i++) {
      const level = book.asks[levels - 1 - i];
      const y = i * rowH;
      const frac = level.size / maxSize;
      cumAsk = book.asks.slice(0, levels - i).reduce((a, l) => a + l.size, 0);

      ctx.fillStyle = "rgba(255, 93, 108, 0.10)";
      ctx.fillRect(w - w * (cumAsk / maxCum), y, w * (cumAsk / maxCum), rowH - 1);
      ctx.fillStyle = "rgba(255, 93, 108, 0.32)";
      ctx.fillRect(w - w * frac * 0.72, y, w * frac * 0.72, rowH - 1);

      ctx.fillStyle = ASK;
      ctx.textAlign = "left";
      ctx.fillText(fmtPrice(book.symbol, level.price), 8, y + rowH / 2);
      ctx.fillStyle = "rgba(232, 244, 238, 0.75)";
      ctx.textAlign = "right";
      ctx.fillText(String(level.size), w - 8, y + rowH / 2);
    }

    // spread row
    const spreadY = levels * rowH;
    const spread = book.asks[0].price - book.bids[0].price;
    const mid = (book.asks[0].price + book.bids[0].price) / 2;
    ctx.fillStyle = "rgba(22, 34, 42, 0.9)";
    ctx.fillRect(0, spreadY, w, rowH - 1);
    ctx.fillStyle = "#e8f4ee";
    ctx.textAlign = "center";
    ctx.font = "bold 11px var(--font-jetbrains-mono), monospace";
    ctx.fillText(`${fmtPrice(book.symbol, mid)}  Δ${spread.toFixed(2)}`, w / 2, spreadY + rowH / 2);
    ctx.font = "10px var(--font-jetbrains-mono), monospace";

    // bids: best just below the spread row
    for (let i = 0; i < levels; i++) {
      const level = book.bids[i];
      const y = (levels + 1 + i) * rowH;
      const frac = level.size / maxSize;
      cumBid += level.size;

      ctx.fillStyle = "rgba(54, 248, 165, 0.08)";
      ctx.fillRect(w - w * (cumBid / maxCum), y, w * (cumBid / maxCum), rowH - 1);
      ctx.fillStyle = "rgba(54, 248, 165, 0.30)";
      ctx.fillRect(w - w * frac * 0.72, y, w * frac * 0.72, rowH - 1);

      ctx.fillStyle = BID;
      ctx.textAlign = "left";
      ctx.fillText(fmtPrice(book.symbol, level.price), 8, y + rowH / 2);
      ctx.fillStyle = "rgba(232, 244, 238, 0.75)";
      ctx.textAlign = "right";
      ctx.fillText(String(level.size), w - 8, y + rowH / 2);
    }
  }, [book]);

  return (
    <div className="panel flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-edge px-4 py-2">
        <span className="text-xs uppercase tracking-widest text-fog">Depth · {book?.symbol ?? "—"}</span>
        <span className="text-[10px] text-mist">14×2 levels</span>
      </div>
      <div className="min-h-0 flex-1 p-2">
        {book ? (
          <canvas ref={canvasRef} className="h-full w-full" />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-mist">awaiting book…</div>
        )}
      </div>
    </div>
  );
}
