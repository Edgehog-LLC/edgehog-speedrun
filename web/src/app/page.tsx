import Link from "next/link";
import { headers } from "next/headers";
import { EdgehogLogo } from "@/components/EdgehogLogo";
import { LiveTicker } from "@/components/landing/LiveTicker";
import { auth } from "@/lib/auth";

const FEATURES = [
  {
    tag: "WS · 10Hz+",
    title: "Sub-second fanout",
    body: "Order books and prints stream from the feed engine over raw WebSockets. No polling, no REST middleman — the terminal repaints as fast as the wire delivers.",
  },
  {
    tag: "SSE · Redis",
    title: "Flow analytics",
    body: "Order-flow imbalance, EWMA realized vol and tick-to-quote latency percentiles, pushed through Redis pub/sub and rendered live.",
  },
  {
    tag: "SQL · 1.2M rows",
    title: "Tick archive",
    body: "Thirty days of prints in Postgres. Candles, volume profiles and liquidity heatmaps computed on demand — and exported as streaming CSV.",
  },
  {
    tag: "gRPC · proto3",
    title: "Wire-native",
    body: "The data plane speaks protobuf. Snapshots and firehose subscriptions come off the same MarketFeed service the internal tooling uses.",
  },
];

export default async function LandingPage() {
  const session = await auth.api.getSession({ headers: await headers() });

  return (
    <main className="relative min-h-dvh overflow-hidden">
      <div className="grid-bg pointer-events-none absolute inset-0" />

      {/* Nav */}
      <nav className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-3">
          <EdgehogLogo className="h-9 w-14" />
          <div className="leading-tight">
            <div className="font-display text-lg font-bold tracking-wide text-ink">QUILL</div>
            <div className="text-[10px] uppercase tracking-[0.22em] text-mist">Edgehog Trading</div>
          </div>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/terminal" className="text-fog transition-colors hover:text-quill">
            Terminal
          </Link>
          <Link href="/research" className="text-fog transition-colors hover:text-quill">
            Research
          </Link>
          {session ? (
            <Link
              href="/terminal"
              className="rounded border border-quill/40 bg-quill/10 px-4 py-1.5 font-semibold text-quill transition-colors hover:bg-quill/20"
            >
              {session.user.name.split(" ")[0]} ↗
            </Link>
          ) : (
            <Link
              href="/login"
              className="rounded border border-quill/40 bg-quill/10 px-4 py-1.5 font-semibold text-quill transition-colors hover:bg-quill/20"
            >
              Sign in
            </Link>
          )}
        </div>
      </nav>

      {/* Hero */}
      <section className="relative z-10 mx-auto max-w-6xl px-6 pt-16 pb-10 text-center">
        <div className="animate-float-slow mx-auto mb-8 w-40 sm:w-52">
          <EdgehogLogo className="w-full" />
        </div>
        <h1 className="font-display mx-auto max-w-3xl text-4xl font-bold leading-tight sm:text-6xl">
          The market, at{" "}
          <span className="animate-gradient-x bg-gradient-to-r from-quill via-ice to-quill bg-clip-text text-transparent">
            quill level
          </span>
          .
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-fog sm:text-base">
          Quill is Edgehog&apos;s microstructure observatory: live order books, aggressor flow and latency
          telemetry from the simulation feed engine, with a research console over the historical tick archive.
        </p>
        <div className="mt-8 flex items-center justify-center gap-4">
          <Link
            href={session ? "/terminal" : "/register"}
            className="rounded bg-quill px-6 py-2.5 font-display font-bold text-void transition-transform hover:scale-105"
          >
            {session ? "Enter the terminal" : "Request access"}
          </Link>
          <Link
            href="/research"
            className="rounded border border-edge-bright px-6 py-2.5 font-display font-semibold text-ink transition-colors hover:border-quill/50 hover:text-quill"
          >
            Research console
          </Link>
        </div>
      </section>

      {/* Live strip */}
      <section className="relative z-10 mx-auto max-w-6xl px-6">
        <LiveTicker />
      </section>

      {/* Features */}
      <section className="relative z-10 mx-auto grid max-w-6xl grid-cols-1 gap-4 px-6 py-14 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f) => (
          <div key={f.title} className="panel group p-5 transition-colors hover:border-quill/30">
            <div className="mb-3 inline-block rounded-sm border border-edge-bright px-2 py-0.5 text-[10px] uppercase tracking-widest text-fog group-hover:border-quill/40 group-hover:text-quill">
              {f.tag}
            </div>
            <h3 className="font-display mb-2 text-lg font-semibold text-ink">{f.title}</h3>
            <p className="text-xs leading-relaxed text-fog">{f.body}</p>
          </div>
        ))}
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-edge">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6 text-xs text-mist">
          <span>
            Built in Chicago by{" "}
            <a
              href="https://www.edgehogtrading.com"
              className="text-fog transition-colors hover:text-quill"
              target="_blank"
              rel="noreferrer"
            >
              Edgehog Trading
            </a>
          </span>
          <span className="tabular-nums">quill v1.4.2 · sim data only</span>
        </div>
      </footer>
    </main>
  );
}
