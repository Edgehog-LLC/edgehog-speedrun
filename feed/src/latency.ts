/**
 * Rolling tick-to-quote latency reservoir (microseconds).
 * Measures real wall time spent building + serializing + fanning out
 * each book update, which is the closest thing this engine has to a
 * tick-to-quote path.
 */
export class LatencyReservoir {
  private samples: number[] = [];
  private readonly cap: number;

  constructor(cap = 2048) {
    this.cap = cap;
  }

  record(us: number): void {
    this.samples.push(us);
    if (this.samples.length > this.cap) this.samples.splice(0, this.samples.length - this.cap);
  }

  quantile(q: number): number {
    if (this.samples.length === 0) return 0;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.floor(q * sorted.length));
    return Math.round(sorted[idx] * 10) / 10;
  }
}
