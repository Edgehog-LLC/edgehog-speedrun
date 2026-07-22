import path from "node:path";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";

const PROTO_PATH = process.env.PROTO_PATH ?? path.resolve(process.cwd(), "../proto/marketfeed.proto");
const FEED_GRPC_URL = process.env.FEED_GRPC_URL ?? "localhost:50051";

export interface ProtoLevel {
  price: number;
  size: number;
}

export interface ProtoBook {
  symbol: string;
  ts_ms: number;
  bids: ProtoLevel[];
  asks: ProtoLevel[];
}

export interface ProtoSymbolStats {
  symbol: string;
  mid: number;
  spread: number;
  imbalance: number;
  realized_vol: number;
  ofi: number;
  last_price: number;
  change_pct: number;
  trade_count: number;
  volume: number;
}

export interface ProtoEngineStats {
  ts_ms: number;
  msgs_per_sec: number;
  trades_per_sec: number;
  tick_to_quote_p50_us: number;
  tick_to_quote_p99_us: number;
  uptime_sec: number;
  symbols: ProtoSymbolStats[];
}

export interface ProtoSnapshot {
  stats: ProtoEngineStats;
  books: ProtoBook[];
}

declare global {
  // eslint-disable-next-line no-var
  var __quillGrpcClient: grpc.Client | undefined;
}

function buildClient(): grpc.Client {
  const packageDef = protoLoader.loadSync(PROTO_PATH, {
    keepCase: true,
    longs: Number,
    defaults: true,
  });
  const proto = grpc.loadPackageDefinition(packageDef) as any;
  return new proto.marketfeed.v1.MarketFeed(FEED_GRPC_URL, grpc.credentials.createInsecure());
}

function getClient(): grpc.Client {
  if (!globalThis.__quillGrpcClient) globalThis.__quillGrpcClient = buildClient();
  return globalThis.__quillGrpcClient;
}

/** Fetch a point-in-time snapshot (books + engine stats) from the feed engine over gRPC. */
export function getFeedSnapshot(symbols: string[] = [], timeoutMs = 2500): Promise<ProtoSnapshot> {
  return new Promise((resolve, reject) => {
    const client = getClient() as any;
    const deadline = new Date(Date.now() + timeoutMs);
    client.GetSnapshot({ symbols }, { deadline }, (err: Error | null, res: ProtoSnapshot) => {
      if (err) reject(err);
      else resolve(res);
    });
  });
}
