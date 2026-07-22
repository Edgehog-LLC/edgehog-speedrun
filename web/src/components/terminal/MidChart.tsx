"use client";

import { useEffect, useRef } from "react";
import type { BookMsg, TradeMsg } from "@/lib/feed-types";
import { fmtPrice } from "@/lib/format";

interface Point {
  ts: number;
  mid: number;
  bestBid: number;
  bestAsk: number;
}

const WINDOW_MS = 120_000;

/**
 * Rolling 2-minute mid-price ribbon with the bid/ask band and aggressor
 * prints overlaid. History lives in a ref; the canvas repaints per frame.
 */
export function MidChart({ book, trades, symbol }: { book: BookMsg | null; trades: TradeMsg[]; symbol: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const historyRef = useRef<Point[]>([]);
  const symbolRef = useRef(symbol);

  if (symbolRef.current !== symbol) {
    symbolRef.current = symbol;
    historyRef.current = [];
  }

  useEffect(() => {
    if (!book || book.symbol !== symbolRef.current) return;
    const mid = (book.bids[0].price + book.asks[0].price) / 2;
    historyRef.current.push({ ts: book.ts, mid, bestBid: book.bids[0].price, bestAsk: book.asks[0].price });
    const cutoff = Date.now() - WINDOW_MS;
    while (historyRef.current.length > 0 && historyRef.current[0].ts < cutoff) {
      historyRef.current.shift();
    }
  }, [book]);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const { clientWidth: w, clientHeight: h } = canvas;
      if (w === 0 || h === 0) return;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const pts = historyRef.current;
      if (pts.length < 2) return;

      const now = Date.now();
      // stretch to the data until a full window has accumulated
      const t0 = Math.max(now - WINDOW_MS, Math.min(pts[0].ts, now - 5000));
      const span = now - t0;
      let lo = Infinity;
      let hi = -Infinity;
      for (const p of pts) {
        if (p.bestBid < lo) lo = p.bestBid;
        if (p.bestAsk > hi) hi = p.bestAsk;
      }
      const pad = (hi - lo) * 0.12 || 1;
      lo -= pad;
      hi += pad;

      const x = (ts: number) => ((ts - t0) / span) * w;
      const y = (px: number) => h - ((px - lo) / (hi - lo)) * h;

      // horizontal gridlines
      ctx.strokeStyle = "rgba(22, 34, 42, 0.8)";
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, (h / 4) * i);
        ctx.lineTo(w, (h / 4) * i);
        ctx.stroke();
      }

      // bid/ask band
      ctx.beginPath();
      ctx.moveTo(x(pts[0].ts), y(pts[0].bestAsk));
      for (const p of pts) ctx.lineTo(x(p.ts), y(p.bestAsk));
      for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(x(pts[i].ts), y(pts[i].bestBid));
      ctx.closePath();
      ctx.fillStyle = "rgba(125, 211, 252, 0.07)";
      ctx.fill();

      // mid line with glow
      ctx.beginPath();
      ctx.moveTo(x(pts[0].ts), y(pts[0].mid));
      for (const p of pts) ctx.lineTo(x(p.ts), y(p.mid));
      ctx.strokeStyle = "#36f8a5";
      ctx.lineWidth = 1.6;
      ctx.shadowColor = "rgba(54, 248, 165, 0.6)";
      ctx.shadowBlur = 6;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // aggressor prints
      for (const t of trades) {
        if (t.symbol !== symbolRef.current || t.ts < t0) continue;
        ctx.beginPath();
        ctx.arc(x(t.ts), y(t.price), Math.min(6, 1.5 + Math.sqrt(t.size) * 0.5), 0, Math.PI * 2);
        ctx.fillStyle = t.side === "buy" ? "rgba(54, 248, 165, 0.55)" : "rgba(255, 93, 108, 0.55)";
        ctx.fill();
      }

      // last price label
      const last = pts[pts.length - 1];
      ctx.fillStyle = "#e8f4ee";
      ctx.font = "bold 11px var(--font-jetbrains-mono), monospace";
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText(fmtPrice(symbolRef.current, last.mid), w - 6, y(last.mid) - 4);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [trades]);

  return (
    <div className="panel flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-edge px-4 py-2">
        <span className="text-xs uppercase tracking-widest text-fog">Mid · {symbol} · 2m window</span>
        <span className="flex items-center gap-3 text-[10px] text-mist">
          <span className="flex items-center gap-1">
            <span className="inline-block size-1.5 rounded-full bg-quill" /> buy flow
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block size-1.5 rounded-full bg-ember" /> sell flow
          </span>
        </span>
      </div>
      <div className="min-h-0 flex-1 p-2">
        <canvas ref={canvasRef} className="h-full w-full" />
      </div>
    </div>
  );
}
