import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

declare global {
  // eslint-disable-next-line no-var
  var __quillPool: Pool | undefined;
}

export const pool =
  globalThis.__quillPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 12,
  });

if (process.env.NODE_ENV !== "production") globalThis.__quillPool = pool;

export const db = drizzle(pool, { schema });
