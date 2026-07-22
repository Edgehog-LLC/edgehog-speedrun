import { Readable } from "node:stream";
import { headers } from "next/headers";
import { to as copyTo } from "pg-copy-streams";
import { pool } from "@/lib/db";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

const SYMBOL_RE = /^[A-Z]{1,8}$/;

/**
 * Streaming CSV export straight out of Postgres COPY — the whole result
 * never materializes in app memory, so multi-million row pulls are fine.
 */
export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const symbol = url.searchParams.get("symbol") ?? "ES";
  const days = Math.min(30, Math.max(1, Number(url.searchParams.get("days") ?? 1)));
  if (!SYMBOL_RE.test(symbol)) return Response.json({ error: "bad symbol" }, { status: 400 });

  // symbol is whitelist-validated and days is clamped; COPY can't take bind params
  const innerSql = `
    SELECT symbol, ts, price, qty AS size, side, venue
    FROM ticks
    WHERE symbol = '${symbol}'
      AND ts >= (SELECT max(ts) FROM ticks WHERE symbol = '${symbol}') - make_interval(days => ${days})
    ORDER BY ts`;

  const client = await pool.connect();
  try {
    // Dry-run first so SQL errors come back as JSON instead of a dead stream.
    await client.query(`SELECT * FROM (${innerSql}) q LIMIT 0`);

    const copyStream = client.query(copyTo(`COPY (${innerSql}) TO STDOUT WITH (FORMAT csv, HEADER true)`));

    copyStream.on("end", () => client.release());
    copyStream.on("error", (err) => {
      console.error(`[research/export] COPY failed: ${err.message}`);
      client.release();
    });
    req.signal.addEventListener("abort", () => copyStream.destroy());

    const filename = `quill-${symbol.toLowerCase()}-${days}d.csv`;
    return new Response(Readable.toWeb(copyStream) as ReadableStream, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    client.release();
    const message = err instanceof Error ? err.message : "export failed";
    console.error(`[research/export] ${message}`);
    return Response.json({ error: message }, { status: 500 });
  }
}
