import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[wait-for-db] DATABASE_URL is not set");
  process.exit(1);
}

const redacted = url.replace(/\/\/([^:]+):[^@]+@/, "//$1:***@");
const deadline = Date.now() + 60_000;

// AggregateError (e.g. ECONNREFUSED on both ::1 and 127.0.0.1) has an empty
// .message — dig the useful detail out.
function describe(err) {
  if (err instanceof AggregateError && err.errors?.length) {
    return err.errors.map((e) => e.message ?? e.code ?? String(e)).join("; ");
  }
  return err.message || err.code || String(err);
}

for (;;) {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
    await client.query("SELECT 1");
    await client.end();
    console.log(`[wait-for-db] postgres is ready (${redacted})`);
    process.exit(0);
  } catch (err) {
    await client.end().catch(() => {});
    if (Date.now() > deadline) {
      console.error(`[wait-for-db] gave up waiting for postgres at ${redacted}`);
      console.error(`[wait-for-db] last error: ${describe(err)}`);
      process.exit(1);
    }
    console.log(`[wait-for-db] postgres not ready yet (${describe(err)}), retrying...`);
    await new Promise((r) => setTimeout(r, 1500));
  }
}
