import Redis from "ioredis";
import { pool } from "@/lib/db";
import { getFeedSnapshot } from "@/lib/grpc";

export const dynamic = "force-dynamic";

async function check<T>(fn: () => Promise<T>): Promise<{ ok: boolean; detail?: string }> {
  try {
    await fn();
    return { ok: true };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

/** Aggregate health of every dependency. Handy first stop when something is off. */
export async function GET() {
  const [postgres, redis, feed] = await Promise.all([
    check(async () => {
      const res = await pool.query("SELECT count(*)::int AS n FROM ticks");
      return res.rows[0];
    }),
    check(async () => {
      const r = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
        connectTimeout: 2000,
        maxRetriesPerRequest: 1,
        retryStrategy: () => null,
      });
      try {
        await r.ping();
      } finally {
        r.disconnect();
      }
    }),
    check(() => getFeedSnapshot([], 2000)),
  ]);

  const ok = postgres.ok && redis.ok && feed.ok;
  return Response.json(
    {
      ok,
      services: { postgres, redis, feedGrpc: feed },
      env: {
        databaseUrl: Boolean(process.env.DATABASE_URL),
        redisUrl: Boolean(process.env.REDIS_URL),
        feedGrpcUrl: process.env.FEED_GRPC_URL ?? null,
        feedWsUrl: process.env.NEXT_PUBLIC_FEED_WS_URL ?? null,
      },
      ts: new Date().toISOString(),
    },
    { status: ok ? 200 : 503 },
  );
}
