"use client";

import { useEffect, useRef, useState } from "react";
import { fmtCompact } from "@/lib/format";

const SYMBOLS = ["ES", "NQ", "CL", "GC"];
const RANGES = [
  { days: 1, label: "1D" },
  { days: 7, label: "7D" },
  { days: 30, label: "30D" },
];
const VIEWS = [
  { id: "candles", label: "Candles" },
  { id: "profile", label: "Volume profile" },
  { id: "heatmap", label: "Liquidity heatmap" },
] as const;

type ViewId = (typeof VIEWS)[number]["id"];

interface QueryResult {
  symbol: string;
  view: ViewId;
  days: number;
  rows: Record<string, unknown>[];
  scannedRows: number;
  elapsedMs: number;
}

export function ResearchClient({ archiveRows }: { archiveRows: number }) {
  const [symbol, setSymbol] = useState("ES");
  const [days, setDays] = useState(7);
  const [view, setView] = useState<ViewId>("candles");
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const runQuery = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/research/query?symbol=${symbol}&days=${days}&view=${view}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `query failed (${res.status})`);
      setResult(json as QueryResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : "query failed");
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runQuery();
  }, [runQuery]);

  async function onImport(file: File) {
    setImportStatus(`uploading ${file.name}…`);
    const body = new FormData();
    body.append("file", file);
    try {
      const res = await fetch("/api/research/import", { method: "POST", body });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `import failed (${res.status})`);
      setImportStatus(
        `imported ${Number(json.importedRows).toLocaleString()} rows from ${json.file} in ${json.elapsedMs}ms`,
      );
      void runQuery();
    } catch (err) {
      setImportStatus(`import failed: ${err instanceof Error ? err.message : "unknown error"}`);
    }
  }

  const seg = (isActive: boolean) =>
    `rounded px-3 py-1.5 text-xs transition-colors ${
      isActive ? "bg-quill/15 text-quill" : "text-fog hover:text-ink"
    }`;

  return (
    <main className="mx-auto flex max-w-[1400px] flex-col gap-3 p-4">
      {/* Controls */}
      <div className="panel flex flex-wrap items-center gap-4 px-4 py-3">
        <div className="flex items-center gap-1">
          {SYMBOLS.map((s) => (
            <button key={s} type="button" className={seg(s === symbol)} onClick={() => setSymbol(s)}>
              {s}
            </button>
          ))}
        </div>
        <div className="h-5 w-px bg-edge" />
        <div className="flex items-center gap-1">
          {RANGES.map((r) => (
            <button key={r.days} type="button" className={seg(r.days === days)} onClick={() => setDays(r.days)}>
              {r.label}
            </button>
          ))}
        </div>
        <div className="h-5 w-px bg-edge" />
        <div className="flex items-center gap-1">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" className={seg(v.id === view)} onClick={() => setView(v.id)}>
              {v.label}
            </button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <a
            href={`/api/research/export?symbol=${symbol}&days=${days}`}
            className="rounded border border-edge-bright px-3 py-1.5 text-xs text-ink transition-colors hover:border-quill/50 hover:text-quill"
            download
          >
            ⬇ Export CSV
          </a>
          <ImportButton onFile={onImport} />
        </div>
      </div>

      {/* Query stats line */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-1 text-[11px] text-mist tabular-nums">
        <span>
          archive: <span className="text-fog">{archiveRows.toLocaleString()}</span> rows
        </span>
        {result && (
          <>
            <span>
              scanned: <span className="text-fog">{result.scannedRows.toLocaleString()}</span> rows
            </span>
            <span>
              query: <span className={result.elapsedMs > 500 ? "text-amber" : "text-quill"}>{result.elapsedMs}ms</span>
            </span>
            <span>
              result: <span className="text-fog">{result.rows.length}</span> buckets
            </span>
          </>
        )}
        {loading && <span className="text-amber">running…</span>}
        {importStatus && <span className="text-ice">{importStatus}</span>}
      </div>

      {error && (
        <div className="rounded border border-ember/40 bg-ember-deep/40 px-4 py-3 text-xs text-ember">
          query error: {error}
        </div>
      )}

      {/* Views */}
      <div className="panel min-h-[480px] p-4">
        {!result && !error && <div className="flex h-[440px] items-center justify-center text-xs text-mist">…</div>}
        {result?.view === "candles" && <CandleChart rows={result.rows} />}
        {result?.view === "profile" && <VolumeProfile rows={result.rows} />}
        {result?.view === "heatmap" && <Heatmap rows={result.rows} />}
      </div>
    </main>
  );
}

function ImportButton({ onFile }: { onFile: (f: File) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="rounded border border-edge-bright px-3 py-1.5 text-xs text-ink transition-colors hover:border-ice/50 hover:text-ice"
      >
        ⬆ Import CSV
      </button>
    </>
  );
}

// ---------------------------------------------------------------------------
// Candles
// ---------------------------------------------------------------------------
function CandleChart({ rows }: { rows: Record<string, unknown>[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (rows.length === 0) return;

    const candles = rows.map((r) => ({
      open: Number(r.open),
      high: Number(r.high),
      low: Number(r.low),
      close: Number(r.close),
      volume: Number(r.volume),
    }));

    const lo = Math.min(...candles.map((c) => c.low));
    const hi = Math.max(...candles.map((c) => c.high));
    const maxVol = Math.max(...candles.map((c) => c.volume), 1);
    const pad = (hi - lo) * 0.05 || 1;
    const priceH = h * 0.74;
    const volH = h * 0.2;
    const y = (px: number) => priceH - ((px - (lo - pad)) / (hi - lo + 2 * pad)) * priceH;

    const bw = w / candles.length;
    candles.forEach((c, i) => {
      const cx = i * bw + bw / 2;
      const up = c.close >= c.open;
      const color = up ? "#36f8a5" : "#ff5d6c";

      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, y(c.high));
      ctx.lineTo(cx, y(c.low));
      ctx.stroke();

      ctx.fillStyle = up ? "rgba(54, 248, 165, 0.85)" : "rgba(255, 93, 108, 0.85)";
      const bodyTop = y(Math.max(c.open, c.close));
      const bodyBot = y(Math.min(c.open, c.close));
      ctx.fillRect(cx - Math.max(1, bw * 0.32), bodyTop, Math.max(2, bw * 0.64), Math.max(1, bodyBot - bodyTop));

      ctx.fillStyle = up ? "rgba(54, 248, 165, 0.25)" : "rgba(255, 93, 108, 0.25)";
      const vh = (c.volume / maxVol) * volH;
      ctx.fillRect(cx - Math.max(1, bw * 0.32), h - vh, Math.max(2, bw * 0.64), vh);
    });
  }, [rows]);

  return <canvas ref={canvasRef} className="h-[460px] w-full" />;
}

// ---------------------------------------------------------------------------
// Volume profile
// ---------------------------------------------------------------------------
function VolumeProfile({ rows }: { rows: Record<string, unknown>[] }) {
  const parsed = rows
    .map((r) => ({
      lo: Number(r.price_lo),
      hi: Number(r.price_hi),
      buy: Number(r.buy_volume ?? 0),
      sell: Number(r.sell_volume ?? 0),
    }))
    .reverse(); // highest price on top
  const maxTotal = Math.max(...parsed.map((p) => p.buy + p.sell), 1);

  return (
    <div className="flex h-[460px] flex-col justify-between gap-px overflow-hidden">
      {parsed.map((p) => (
        <div key={`${p.lo}-${p.hi}`} className="group flex min-h-0 flex-1 items-center gap-2">
          <span className="w-24 shrink-0 text-right text-[9px] text-mist tabular-nums">{p.lo.toFixed(2)}</span>
          <div className="relative h-full min-h-[3px] flex-1">
            <div
              className="absolute inset-y-0 left-0 bg-quill/40 transition-all group-hover:bg-quill/70"
              style={{ width: `${(p.buy / maxTotal) * 100}%` }}
            />
            <div
              className="absolute inset-y-0 bg-ember/40 transition-all group-hover:bg-ember/70"
              style={{ left: `${(p.buy / maxTotal) * 100}%`, width: `${(p.sell / maxTotal) * 100}%` }}
            />
          </div>
          <span className="w-16 shrink-0 text-[9px] text-mist tabular-nums">{fmtCompact(p.buy + p.sell)}</span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Liquidity heatmap (day-of-week × hour)
// ---------------------------------------------------------------------------
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function Heatmap({ rows }: { rows: Record<string, unknown>[] }) {
  const grid = new Map<string, number>();
  let max = 1;
  for (const r of rows) {
    const v = Number(r.volume);
    grid.set(`${r.dow}-${r.hour}`, v);
    if (v > max) max = v;
  }

  return (
    <div className="flex h-[460px] flex-col justify-center gap-1 overflow-x-auto">
      <div className="ml-12 flex gap-1">
        {Array.from({ length: 24 }, (_, hr) => (
          <span key={hr} className="w-full min-w-6 text-center text-[8px] text-mist tabular-nums">
            {hr}
          </span>
        ))}
      </div>
      {DOW.map((label, dow) => (
        <div key={label} className="flex items-center gap-1">
          <span className="w-11 shrink-0 text-right text-[9px] text-mist">{label}</span>
          {Array.from({ length: 24 }, (_, hr) => {
            const v = grid.get(`${dow}-${hr}`) ?? 0;
            const t = v / max;
            return (
              <div
                key={hr}
                title={`${label} ${hr}:00 UTC — ${v.toLocaleString()} contracts`}
                className="aspect-square w-full min-w-6 rounded-[3px] transition-transform hover:scale-110"
                style={{
                  background:
                    t === 0
                      ? "rgba(22, 34, 42, 0.5)"
                      : `rgba(54, 248, 165, ${0.08 + t * 0.85})`,
                }}
              />
            );
          })}
        </div>
      ))}
      <p className="ml-12 mt-2 text-[10px] text-mist">traded volume by UTC hour · brighter = heavier flow</p>
    </div>
  );
}
