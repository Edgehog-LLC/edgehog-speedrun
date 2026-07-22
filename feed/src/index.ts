import { createServer } from "node:http";
import process from "node:process";
import Redis from "ioredis";
import { WebSocketServer, WebSocket } from "ws";
import { MarketSim, SYMBOLS, type SymbolStats } from "./sim.js";
import { LatencyReservoir } from "./latency.js";
import { startGrpcServer } from "./grpc.js";

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";
const WS_PORT = Number(process.env.FEED_WS_PORT ?? 4001);
const GRPC_PORT = Number(process.env.FEED_GRPC_PORT ?? 50051);
const BOOK_HZ = 10;
const STATS_HZ = 4;

const log = (msg: string) => console.log(`[feed] ${new Date().toISOString()} ${msg}`);

const sims = new Map<string, MarketSim>(SYMBOLS.map((s) => [s.symbol, new MarketSim(s)]));
const latency = new LatencyReservoir();
const bootTs = Date.now();

let msgCounter = 0;
let tradeCounter = 0;
let msgsPerSec = 0;
let tradesPerSec = 0;

// ---------------------------------------------------------------------------
// Redis publisher
// ---------------------------------------------------------------------------
const redis = new Redis(REDIS_URL, {
  retryStrategy: (times) => Math.min(times * 200, 2000),
  maxRetriesPerRequest: null,
});
redis.on("connect", () => log(`redis connected (${REDIS_URL})`));
redis.on("error", (err) => log(`redis error: ${err.message}`));

// ---------------------------------------------------------------------------
// WebSocket fanout (browser-facing firehose)
// ---------------------------------------------------------------------------
const httpServer = createServer((req, res) => {
  if (req.url === "/healthz") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, uptimeSec: Math.round((Date.now() - bootTs) / 1000) }));
    return;
  }
  res.writeHead(404);
  res.end();
});
const wss = new WebSocketServer({ server: httpServer, path: "/ws" });

wss.on("connection", (socket, req) => {
  log(`ws client connected (${req.socket.remoteAddress}) — ${wss.clients.size} total`);
  socket.on("close", () => log(`ws client disconnected — ${wss.clients.size} total`));
});

function broadcast(payload: string): void {
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) client.send(payload);
  }
}

// ---------------------------------------------------------------------------
// Engine loops
// ---------------------------------------------------------------------------
function engineStats() {
  const symbols: SymbolStats[] = [...sims.values()].map((s) => s.stats());
  return {
    type: "stats" as const,
    ts: Date.now(),
    msgsPerSec: Math.round(msgsPerSec * 10) / 10,
    tradesPerSec: Math.round(tradesPerSec * 10) / 10,
    tickToQuoteP50Us: latency.quantile(0.5),
    tickToQuoteP99Us: latency.quantile(0.99),
    uptimeSec: Math.round((Date.now() - bootTs) / 1000),
    symbols,
  };
}

setInterval(() => {
  const ts = Date.now();
  for (const sim of sims.values()) {
    const t0 = process.hrtime.bigint();
    sim.step();
    const book = sim.book(ts);
    const bookPayload = JSON.stringify(book);
    broadcast(bookPayload);
    redis.publish(`quill:book:${book.symbol}`, bookPayload).catch(() => {});
    latency.record(Number(process.hrtime.bigint() - t0) / 1000);
    msgCounter += 1;

    for (const trade of sim.trades(ts)) {
      const tradePayload = JSON.stringify(trade);
      broadcast(tradePayload);
      redis.publish(`quill:trades:${trade.symbol}`, tradePayload).catch(() => {});
      msgCounter += 1;
      tradeCounter += 1;
    }
  }
}, 1000 / BOOK_HZ);

setInterval(() => {
  const stats = engineStats();
  const payload = JSON.stringify(stats);
  broadcast(payload);
  redis.publish("quill:stats", payload).catch(() => {});
  msgCounter += 1;
}, 1000 / STATS_HZ);

// throughput accounting (1s EWMA-ish window)
setInterval(() => {
  msgsPerSec = 0.5 * msgsPerSec + 0.5 * msgCounter;
  tradesPerSec = 0.5 * tradesPerSec + 0.5 * tradeCounter;
  msgCounter = 0;
  tradeCounter = 0;
}, 1000);

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
httpServer.listen(WS_PORT, "0.0.0.0", () => {
  log(`websocket fanout listening on :${WS_PORT} (path /ws)`);
});

startGrpcServer({ sims, engineStats, port: GRPC_PORT }).then(() => {
  log(`grpc MarketFeed service listening on :${GRPC_PORT}`);
  log(`simulating ${sims.size} symbols: ${[...sims.keys()].join(", ")}`);
});
