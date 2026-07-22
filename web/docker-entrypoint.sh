#!/bin/sh
# Boot sequence: wait for Postgres, sync the Drizzle schema, seed the tick
# archive (skips if already populated), then start the dev server.
set -e

echo "[web] waiting for postgres..."
node scripts/wait-for-db.mjs

echo "[web] syncing schema (drizzle-kit push)..."
npx drizzle-kit push --force

echo "[web] seeding tick archive..."
npx tsx scripts/seed.ts

echo "[web] starting next dev on :3000"
exec npm run dev
