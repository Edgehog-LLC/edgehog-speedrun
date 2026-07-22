/**
 * Seeds the tick archive with ~30 days of synthetic prints (deterministic RNG,
 * U-shaped intraday intensity so the liquidity heatmap has structure).
 * Streams rows through Postgres COPY — ~1.2M rows land in a few seconds.
 *
 * Idempotent: skips if the archive already has data.
 */
import { Client } from "pg";
import { from as copyFrom } from "pg-copy-streams";

const TOTAL_ROWS = Number(process.env.SEED_ROWS ?? 1_200_000);
const DAYS = 30;

interface Spec {
  symbol: string;
  px0: number;
  tick: number;
  vol: number;
  baseSize: number;
  share: number;
}

const SPECS: Spec[] = [
  { symbol: "ES", px0: 6874.25, tick: 0.25, vol: 0.00005, baseSize: 42, share: 0.34 },
  { symbol: "NQ", px0: 25411.75, tick: 0.25, vol: 0.00008, baseSize: 18, share: 0.28 },
  { symbol: "CL", px0: 67.83, tick: 0.01, vol: 0.00012, baseSize: 26, share: 0.22 },
  { symbol: "GC", px0: 3419.6, tick: 0.1, vol: 0.00007, baseSize: 14, share: 0.16 },
];

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** U-shaped intraday activity: heavy at the open/close of the US session (UTC hours). */
function hourIntensity(hour: number): number {
  const usOpen = 14.5; // 09:30 ET in UTC (ish)
  const usClose = 21;
  const d1 = Math.exp(-((hour - usOpen) ** 2) / 6);
  const d2 = Math.exp(-((hour - usClose) ** 2) / 5);
  return 0.25 + 2.2 * d1 + 1.6 * d2;
}

// normalize so the intensity curve has mean 1 (keeps total row counts on target)
const INTENSITY_MEAN = (() => {
  let sum = 0;
  for (let h = 0; h < 24; h += 0.25) sum += hourIntensity(h);
  return sum / 96;
})();

function* generateSymbol(spec: Spec, rows: number, endMs: number): Generator<string> {
  const rand = mulberry32(spec.symbol.charCodeAt(0) * 7919 + spec.symbol.charCodeAt(1));
  const startMs = endMs - DAYS * 86_400_000;
  // average gap chosen so `rows` prints roughly fill the window
  const avgGapMs = (endMs - startMs) / rows;

  // First pass: timestamps + raw log-price walk.
  const tss = new Float64Array(rows);
  const logPx = new Float64Array(rows);
  let ts = startMs;
  let lp = Math.log(spec.px0 * (0.97 + rand() * 0.03));
  let momentum = 0;
  let n = 0;
  for (let i = 0; i < rows && ts < endMs; i++) {
    const hour = new Date(ts).getUTCHours() + new Date(ts).getUTCMinutes() / 60;
    const gap = (-Math.log(1 - rand()) * avgGapMs * INTENSITY_MEAN) / hourIntensity(hour);
    ts += Math.max(5, gap);

    const g = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    momentum = momentum * 0.995 + g * 0.05;
    lp += spec.vol * (g + momentum * 0.15);

    tss[n] = ts;
    logPx[n] = lp;
    n++;
  }

  // Brownian-bridge de-trend so the archive ends where the live sim starts.
  const drift = logPx[n - 1] - Math.log(spec.px0);
  for (let i = 0; i < n; i++) {
    const lpAdj = logPx[i] - (drift * (i + 1)) / n;
    const price = Math.max(spec.tick * 20, Math.exp(lpAdj));
    const px = Math.round(price / spec.tick) * spec.tick;
    const trendUp = i > 0 && logPx[i] > logPx[i - 1];
    const side = rand() < (trendUp ? 0.62 : 0.38) ? "buy" : "sell";
    const size = Math.max(1, Math.round(-Math.log(1 - rand()) * spec.baseSize * 0.6));
    yield `${spec.symbol},${new Date(tss[i]).toISOString()},${px.toFixed(6)},${size},${side},SIM\n`;
  }
}

async function main() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  const existing = await client.query("SELECT count(*)::bigint AS n FROM ticks");
  const n = Number(existing.rows[0].n);
  if (n > 0) {
    console.log(`[seed] tick archive already has ${n.toLocaleString()} rows — skipping`);
    await client.end();
    return;
  }

  console.log(`[seed] seeding ~${TOTAL_ROWS.toLocaleString()} ticks across ${SPECS.length} symbols (${DAYS} days)...`);
  const t0 = Date.now();
  const endMs = Date.now();

  const stream = client.query(
    copyFrom("COPY ticks (symbol, ts, price, size, side, venue) FROM STDIN WITH (FORMAT csv)"),
  );

  const write = (chunk: string) =>
    new Promise<void>((resolve, reject) => {
      if (stream.write(chunk)) return resolve();
      const onDrain = () => {
        stream.off("error", onError);
        resolve();
      };
      const onError = (err: Error) => {
        stream.off("drain", onDrain);
        reject(err);
      };
      stream.once("drain", onDrain);
      stream.once("error", onError);
    });

  for (const spec of SPECS) {
    const rows = Math.round(TOTAL_ROWS * spec.share);
    let buffer = "";
    let count = 0;
    for (const line of generateSymbol(spec, rows, endMs)) {
      buffer += line;
      count++;
      if (buffer.length > 262_144) {
        await write(buffer);
        buffer = "";
      }
    }
    if (buffer) await write(buffer);
    console.log(`[seed]   ${spec.symbol}: ${count.toLocaleString()} rows`);
  }

  await new Promise<void>((resolve, reject) => {
    stream.once("finish", resolve);
    stream.once("error", reject);
    stream.end();
  });

  const total = await client.query("SELECT count(*)::bigint AS n FROM ticks");
  await client.query("ANALYZE ticks");
  console.log(
    `[seed] done — ${Number(total.rows[0].n).toLocaleString()} rows in ${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );
  await client.end();
}

main().catch((err) => {
  console.error(`[seed] failed: ${err.message}`);
  process.exit(1);
});
