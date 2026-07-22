import type { Metadata } from "next";
import { TerminalClient } from "@/components/terminal/TerminalClient";
import { getFeedSnapshot } from "@/lib/grpc";
import type { BookMsg } from "@/lib/feed-types";

export const metadata: Metadata = { title: "Terminal" };
export const dynamic = "force-dynamic";

/**
 * Server component: pull an initial snapshot from the feed engine over gRPC
 * so the terminal paints instantly, then hand off to the WebSocket stream.
 */
export default async function TerminalPage() {
  const initialBooks: Record<string, BookMsg> = {};
  let snapshotError: string | null = null;

  try {
    const snapshot = await getFeedSnapshot();
    for (const b of snapshot.books) {
      initialBooks[b.symbol] = {
        type: "book",
        symbol: b.symbol,
        ts: b.ts_ms,
        bids: b.bids,
        asks: b.asks,
      };
    }
  } catch (err) {
    snapshotError = err instanceof Error ? err.message : "unreachable";
    console.error(`[terminal] feed gRPC snapshot failed: ${snapshotError}`);
  }

  const wsUrl = process.env.NEXT_PUBLIC_FEED_WS_URL ?? "ws://localhost:4001/ws";

  return <TerminalClient wsUrl={wsUrl} initialBooks={initialBooks} snapshotError={snapshotError} />;
}
