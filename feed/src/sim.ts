/**
 * Synthetic market microstructure engine.
 *
 * Each symbol runs an Ornstein-Uhlenbeck mid-price with jump clustering
 * (a cheap Hawkes approximation), a 14-level synthetic limit order book
 * with mean-reverting level sizes, and an aggressor-flow model that keys
 * trade direction off book imbalance. Good enough to look and feel like
 * a real futures feed without shipping licensed market data.
 */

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

interface SymbolSpec {
  symbol: string;
  name: string;
  px0: number;
  tick: number;
  vol: number; // per-step stdev as fraction of price
  decimals: number;
  baseSize: number;
}

export const SYMBOLS: SymbolSpec[] = [
  { symbol: "ES", name: "E-mini S&P 500", px0: 6874.25, tick: 0.25, vol: 0.000045, decimals: 2, baseSize: 42 },
  { symbol: "NQ", name: "E-mini Nasdaq-100", px0: 25411.75, tick: 0.25, vol: 0.00007, decimals: 2, baseSize: 18 },
  { symbol: "CL", name: "Crude Oil", px0: 67.83, tick: 0.01, vol: 0.00011, decimals: 2, baseSize: 26 },
  { symbol: "GC", name: "Gold", px0: 3419.6, tick: 0.1, vol: 0.00006, decimals: 1, baseSize: 14 },
];

const DEPTH = 14;

function gaussian(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export class MarketSim {
  readonly spec: SymbolSpec;
  private mid: number;
  private readonly anchor: number;
  private jumpEnergy = 0; // Hawkes-ish self-excitation
  private bidSizes: number[];
  private askSizes: number[];
  private imbalanceDrift = 0;

  // stats
  private ewmaVar = 0;
  private ofiEwma = 0;
  lastPrice: number;
  tradeCount = 0;
  volume = 0;

  constructor(spec: SymbolSpec) {
    this.spec = spec;
    this.mid = spec.px0;
    this.anchor = spec.px0;
    this.lastPrice = spec.px0;
    this.bidSizes = Array.from({ length: DEPTH }, (_, i) => this.freshSize(i));
    this.askSizes = Array.from({ length: DEPTH }, (_, i) => this.freshSize(i));
  }

  private freshSize(levelIdx: number): number {
    const depthBoost = 1 + levelIdx * 0.35;
    return Math.max(1, Math.round(this.spec.baseSize * depthBoost * (0.4 + Math.random() * 1.2)));
  }

  /** Advance the mid-price process one step (~100ms of market time). */
  step(): void {
    const s = this.spec;
    const prevMid = this.mid;

    // OU mean reversion toward anchor + gaussian noise + jump bursts
    const reversion = (this.anchor - this.mid) * 0.0004;
    let shock = gaussian() * s.vol * this.mid;

    this.jumpEnergy *= 0.94;
    if (Math.random() < 0.006 + this.jumpEnergy * 0.15) {
      shock += (Math.random() < 0.5 ? -1 : 1) * s.vol * this.mid * (4 + Math.random() * 10);
      this.jumpEnergy = Math.min(1, this.jumpEnergy + 0.35);
    }

    this.mid = Math.max(s.tick * 10, this.mid + reversion + shock);

    // slow-moving directional pressure on the book
    this.imbalanceDrift = this.imbalanceDrift * 0.98 + gaussian() * 0.03;
    this.imbalanceDrift = Math.max(-0.6, Math.min(0.6, this.imbalanceDrift));

    // level sizes mean-revert with noise
    for (let i = 0; i < DEPTH; i++) {
      const target = this.spec.baseSize * (1 + i * 0.35);
      this.bidSizes[i] = Math.max(
        1,
        this.bidSizes[i] + (target * (1 + this.imbalanceDrift) - this.bidSizes[i]) * 0.05 + gaussian() * target * 0.09,
      );
      this.askSizes[i] = Math.max(
        1,
        this.askSizes[i] + (target * (1 - this.imbalanceDrift) - this.askSizes[i]) * 0.05 + gaussian() * target * 0.09,
      );
    }

    // realized vol EWMA on log returns (annualized-ish for display)
    const r = Math.log(this.mid / prevMid);
    this.ewmaVar = 0.97 * this.ewmaVar + 0.03 * r * r;
  }

  book(ts: number): BookMsg {
    const s = this.spec;
    const half = Math.max(1, Math.round((s.tick * (1 + this.jumpEnergy * 3)) / s.tick));
    const bestBid = Math.floor(this.mid / s.tick) * s.tick - (half - 1) * s.tick;
    const bestAsk = bestBid + half * s.tick + s.tick;

    const bids: Level[] = [];
    const asks: Level[] = [];
    for (let i = 0; i < DEPTH; i++) {
      bids.push({ price: round(bestBid - i * s.tick, 6), size: Math.round(this.bidSizes[i]) });
      asks.push({ price: round(bestAsk + i * s.tick, 6), size: Math.round(this.askSizes[i]) });
    }
    return { type: "book", symbol: s.symbol, ts, bids, asks };
  }

  /** Sample zero or more aggressor trades for this step. */
  trades(ts: number): TradeMsg[] {
    const out: TradeMsg[] = [];
    const intensity = 0.16 + this.jumpEnergy * 1.1; // per step
    let budget = intensity;
    while (Math.random() < budget) {
      budget *= 0.45;
      const imb = this.topImbalance();
      const buyProb = 0.5 + imb * 0.38 + this.ofiEwma * 0.1;
      const side: "buy" | "sell" = Math.random() < buyProb ? "buy" : "sell";
      const book = this.book(ts);
      const price = side === "buy" ? book.asks[0].price : book.bids[0].price;
      const size = Math.max(1, Math.round(Math.abs(gaussian()) * this.spec.baseSize * 0.45) + 1);

      // consume liquidity at the touch
      if (side === "buy") this.askSizes[0] = Math.max(1, this.askSizes[0] - size);
      else this.bidSizes[0] = Math.max(1, this.bidSizes[0] - size);

      this.ofiEwma = 0.985 * this.ofiEwma + 0.015 * (side === "buy" ? 1 : -1) * Math.min(3, size / this.spec.baseSize);
      this.lastPrice = price;
      this.tradeCount += 1;
      this.volume += size;
      this.jumpEnergy = Math.min(1, this.jumpEnergy + 0.01);
      out.push({ type: "trade", symbol: this.spec.symbol, ts, price, size, side });
    }
    return out;
  }

  topImbalance(): number {
    const b = this.bidSizes[0] + this.bidSizes[1] + this.bidSizes[2];
    const a = this.askSizes[0] + this.askSizes[1] + this.askSizes[2];
    return (b - a) / (b + a);
  }

  stats(): SymbolStats {
    const spreadTicks = this.book(Date.now());
    const spread = round(spreadTicks.asks[0].price - spreadTicks.bids[0].price, 6);
    // annualize the EWMA step variance (calibrated to read like session vol)
    const stepsPerYear = 60 * 60 * 6.5 * 252;
    const realizedVol = Math.sqrt(this.ewmaVar * stepsPerYear) * 100;
    return {
      symbol: this.spec.symbol,
      mid: round(this.mid, this.spec.decimals + 2),
      spread,
      imbalance: round(this.topImbalance(), 4),
      realizedVol: round(realizedVol, 2),
      ofi: round(Math.max(-1, Math.min(1, this.ofiEwma)), 4),
      lastPrice: this.lastPrice,
      changePct: round(((this.mid - this.spec.px0) / this.spec.px0) * 100, 4),
      tradeCount: this.tradeCount,
      volume: this.volume,
    };
  }
}

function round(x: number, dp: number): number {
  const f = 10 ** dp;
  return Math.round(x * f) / f;
}
