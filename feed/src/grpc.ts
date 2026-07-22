import path from "node:path";
import { fileURLToPath } from "node:url";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import type { MarketSim, SymbolStats } from "./sim.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROTO_PATH = process.env.PROTO_PATH ?? path.resolve(__dirname, "../../proto/marketfeed.proto");

interface EngineStatsMsg {
  type: "stats";
  ts: number;
  msgsPerSec: number;
  tradesPerSec: number;
  tickToQuoteP50Us: number;
  tickToQuoteP99Us: number;
  uptimeSec: number;
  symbols: SymbolStats[];
}

interface Deps {
  sims: Map<string, MarketSim>;
  engineStats: () => EngineStatsMsg;
  port: number;
}

function toProtoStats(stats: EngineStatsMsg) {
  return {
    ts_ms: stats.ts,
    msgs_per_sec: stats.msgsPerSec,
    trades_per_sec: stats.tradesPerSec,
    tick_to_quote_p50_us: stats.tickToQuoteP50Us,
    tick_to_quote_p99_us: stats.tickToQuoteP99Us,
    uptime_sec: stats.uptimeSec,
    symbols: stats.symbols.map((s) => ({
      symbol: s.symbol,
      mid: s.mid,
      spread: s.spread,
      imbalance: s.imbalance,
      realized_vol: s.realizedVol,
      ofi: s.ofi,
      last_price: s.lastPrice,
      change_pct: s.changePct,
      trade_count: s.tradeCount,
      volume: s.volume,
    })),
  };
}

export async function startGrpcServer({ sims, engineStats, port }: Deps): Promise<grpc.Server> {
  const packageDef = protoLoader.loadSync(PROTO_PATH, {
    keepCase: true,
    longs: Number,
    defaults: true,
  });
  const proto = grpc.loadPackageDefinition(packageDef) as any;
  const service = proto.marketfeed.v1.MarketFeed.service;

  const server = new grpc.Server();

  server.addService(service, {
    GetSnapshot(call: grpc.ServerUnaryCall<any, any>, callback: grpc.sendUnaryData<any>) {
      const requested: string[] = call.request.symbols?.length ? call.request.symbols : [...sims.keys()];
      const ts = Date.now();
      const books = requested
        .filter((sym) => sims.has(sym))
        .map((sym) => {
          const book = sims.get(sym)!.book(ts);
          return { symbol: book.symbol, ts_ms: book.ts, bids: book.bids, asks: book.asks };
        });
      callback(null, { stats: toProtoStats(engineStats()), books });
    },

    StreamTicks(call: grpc.ServerWritableStream<any, any>) {
      const requested: string[] = call.request.symbols?.length ? call.request.symbols : [...sims.keys()];
      const timer = setInterval(() => {
        const ts = Date.now();
        for (const sym of requested) {
          const sim = sims.get(sym);
          if (!sim) continue;
          const book = sim.book(ts);
          call.write({ book: { symbol: book.symbol, ts_ms: book.ts, bids: book.bids, asks: book.asks } });
        }
        call.write({ stats: toProtoStats(engineStats()) });
      }, 250);
      call.on("cancelled", () => clearInterval(timer));
      call.on("close", () => clearInterval(timer));
    },
  });

  await new Promise<void>((resolve, reject) => {
    server.bindAsync(`0.0.0.0:${port}`, grpc.ServerCredentials.createInsecure(), (err) =>
      err ? reject(err) : resolve(),
    );
  });

  return server;
}
