import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { headers } from "next/headers";
import { from as copyFrom } from "pg-copy-streams";
import { pool } from "@/lib/db";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * CSV tick import. The upload is streamed into a temp table via Postgres
 * COPY, validated, then merged into the archive under venue 'UPLOAD'
 * (so re-importing an export never collides with the SIM archive).
 *
 * Expected header: symbol,ts,price,size,side,venue
 */
export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "missing file field" }, { status: 400 });
  if (file.size === 0) return Response.json({ error: "empty file" }, { status: 400 });
  if (file.size > 256 * 1024 * 1024) return Response.json({ error: "file too large (256MB max)" }, { status: 413 });

  const t0 = performance.now();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `CREATE TEMP TABLE ticks_incoming (
         symbol text, ts timestamptz, price double precision,
         size int, side text, venue text
       ) ON COMMIT DROP`,
    );

    const copyStream = client.query(
      copyFrom("COPY ticks_incoming (symbol, ts, price, size, side, venue) FROM STDIN WITH (FORMAT csv, HEADER true)"),
    );
    await pipeline(Readable.fromWeb(file.stream() as never), copyStream);

    const merged = await client.query(
      `INSERT INTO ticks (symbol, ts, price, size, side, venue)
       SELECT symbol, ts, price, size, side, 'UPLOAD'
       FROM ticks_incoming
       WHERE side IN ('buy', 'sell') AND price > 0 AND size > 0`,
    );
    await client.query("COMMIT");

    return Response.json({
      ok: true,
      file: file.name,
      bytes: file.size,
      importedRows: merged.rowCount,
      elapsedMs: Math.round((performance.now() - t0) * 10) / 10,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    const message = err instanceof Error ? err.message : "import failed";
    console.error(`[research/import] ${message}`);
    return Response.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}
