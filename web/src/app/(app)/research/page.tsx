import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { ResearchClient } from "@/components/research/ResearchClient";

export const metadata: Metadata = { title: "Research" };
export const dynamic = "force-dynamic";

export default async function ResearchPage() {
  let archiveRows = 0;
  try {
    const res = await db.execute<{ n: string }>(sql`SELECT count(*)::bigint AS n FROM ticks`);
    archiveRows = Number(res.rows[0]?.n ?? 0);
  } catch (err) {
    console.error(`[research] archive count failed: ${err instanceof Error ? err.message : err}`);
  }

  return <ResearchClient archiveRows={archiveRows} />;
}
