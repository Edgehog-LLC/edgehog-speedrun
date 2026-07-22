/** Wire types shared by the feed engine's WS/SSE JSON payloads. */

export interface Level {
  price: number;
  size: number;
}

export interface BookMsg {
  type: "book";
  symbol: string;
  ts: number;
  bids: Level[];
  asks: Level[];
}

export interface TradeMsg {
  type: "trade";
  symbol: string;
  ts: number;
  price: number;
  size: number;
  side: "buy" | "sell";
  /** Client-assigned monotonic sequence (stable list identity). */
  seq?: number;
}

export interface SymbolStats {
  symbol: string;
  mid: number;
  spread: number;
  imbalance: number;
  realizedVol: number;
  ofi: number;
  lastPrice: number;
  changePct: number;
  tradeCount: number;
  volume: number;
}

export interface StatsMsg {
  type: "stats";
  ts: number;
  msgsPerSec: number;
  tradesPerSec: number;
  tickToQuoteP50Us: number;
  tickToQuoteP99Us: number;
  uptimeSec: number;
  symbols: SymbolStats[];
}

export type FeedMsg = BookMsg | TradeMsg | StatsMsg;
