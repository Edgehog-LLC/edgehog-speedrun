import { headers } from "next/headers";
import { pool } from "@/lib/db";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

const SYMBOL_RE = /^[A-Z]{1,8}$/;
const VIEWS = new Set(["candles", "profile", "heatmap"]);

/**
 * Research aggregations over the tick archive. These are deliberately
 * straight SQL against the row-store `ticks` table — no cache, no rollups.
 */
export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const symbol = url.searchParams.get("symbol") ?? "ES";
  const view = url.searchParams.get("view") ?? "candles";
  const days = Math.min(30, Math.max(1, Number(url.searchParams.get("days") ?? 7)));

  if (!SYMBOL_RE.test(symbol)) return Response.json({ error: "bad symbol" }, { status: 400 });
  if (!VIEWS.has(view)) return Response.json({ error: "bad view" }, { status: 400 });

  const t0 = performance.now();
  try {
    // Anchor windows to the newest tick so the seeded archive never "ages out".
    const anchorRes = await pool.query<{ anchor: string | null }>(
      "SELECT max(ts)::text AS anchor FROM ticks WHERE symbol = $1",
      [symbol],
    );
    const anchor = anchorRes.rows[0]?.anchor;
    if (!anchor) return Response.json({ error: `no data for ${symbol}` }, { status: 404 });

    const scanRes = await pool.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM ticks WHERE symbol = $1 AND ts >= $2::timestamptz - make_interval(days => $3)",
      [symbol, anchor, days],
    );
    const scannedRows = scanRes.rows[0].n;

    let rows: unknown[] = [];
    if (view === "candles") {
      const bucketSec = days <= 2 ? 900 : days <= 10 ? 3600 : 14400;
      const res = await pool.query(
        `SELECT
           to_timestamp(floor(extract(epoch FROM ts) / $4) * $4) AS bucket,
           (array_agg(price ORDER BY ts ASC))[1]  AS open,
           max(price)                             AS high,
           min(price)                             AS low,
           (array_agg(price ORDER BY ts DESC))[1] AS close,
           sum(size)::bigint                      AS volume,
           count(*)::int                          AS trades
         FROM ticks
         WHERE symbol = $1 AND ts >= $2::timestamptz - make_interval(days => $3)
         GROUP BY 1
         ORDER BY 1`,
        [symbol, anchor, days, bucketSec],
      );
      rows = res.rows;
    } else if (view === "profile") {
      const res = await pool.query(
        `WITH bounds AS (
           SELECT min(price) AS lo, max(price) AS hi
           FROM ticks
           WHERE symbol = $1 AND ts >= $2::timestamptz - make_interval(days => $3)
         )
         SELECT
           width_bucket(price, bounds.lo, bounds.hi + 1e-9, 40)                    AS bucket,
           min(price)                                                              AS price_lo,
           max(price)                                                              AS price_hi,
           sum(size) FILTER (WHERE side = 'buy')::bigint                           AS buy_volume,
           sum(size) FILTER (WHERE side = 'sell')::bigint                          AS sell_volume,
           count(*)::int                                                           AS trades
         FROM ticks, bounds
         WHERE symbol = $1 AND ts >= $2::timestamptz - make_interval(days => $3)
         GROUP BY 1
         ORDER BY 1`,
        [symbol, anchor, days],
      );
      rows = res.rows;
    } else {
      const res = await pool.query(
        `SELECT
           extract(dow  FROM ts)::int  AS dow,
           extract(hour FROM ts)::int  AS hour,
           sum(size)::bigint           AS volume,
           count(*)::int               AS trades
         FROM ticks
         WHERE symbol = $1 AND ts >= $2::timestamptz - make_interval(days => $3)
         GROUP BY 1, 2
         ORDER BY 1, 2`,
        [symbol, anchor, days],
      );
      rows = res.rows;
    }

    return Response.json({
      symbol,
      view,
      days,
      rows,
      scannedRows,
      elapsedMs: Math.round((performance.now() - t0) * 10) / 10,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "query failed";
    console.error(`[research/query] ${message}`);
    return Response.json({ error: message }, { status: 500 });
  }
}
