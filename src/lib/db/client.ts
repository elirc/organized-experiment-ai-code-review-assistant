import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required for database connectivity");
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  var __db: ReturnType<typeof drizzle> | undefined;
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

export const db = globalThis.__db ?? drizzle(pool, { schema });

if (process.env.NODE_ENV !== "production") {
  globalThis.__db = db;
}
