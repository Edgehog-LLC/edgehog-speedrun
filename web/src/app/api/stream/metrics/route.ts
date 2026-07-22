import Redis from "ioredis";

export const dynamic = "force-dynamic";

const STATS_CHANNEL = "quill:stats";

/**
 * Server-Sent Events bridge: Redis pub/sub -> browser.
 * Each connection gets its own Redis subscriber (subscribers can't share a
 * connection with regular commands).
 */
export async function GET(req: Request) {
  const sub = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    retryStrategy: (times) => Math.min(times * 200, 2000),
    maxRetriesPerRequest: null,
  });

  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      sub.on("message", (_channel, message) => {
        safeEnqueue(`event: stats\ndata: ${message}\n\n`);
      });
      sub.on("error", (err) => {
        safeEnqueue(`event: feed-error\ndata: ${JSON.stringify({ error: err.message })}\n\n`);
      });

      // heartbeat keeps proxies from buffering / killing the connection
      const heartbeat = setInterval(() => safeEnqueue(`: hb ${Date.now()}\n\n`), 15000);

      const teardown = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        sub.quit().catch(() => sub.disconnect());
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      req.signal.addEventListener("abort", teardown);

      try {
        await sub.subscribe(STATS_CHANNEL);
        safeEnqueue(`event: hello\ndata: ${JSON.stringify({ channel: STATS_CHANNEL, ts: Date.now() })}\n\n`);
      } catch (err) {
        safeEnqueue(
          `event: feed-error\ndata: ${JSON.stringify({ error: err instanceof Error ? err.message : "redis subscribe failed" })}\n\n`,
        );
      }
    },
    cancel() {
      closed = true;
      sub.quit().catch(() => sub.disconnect());
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
