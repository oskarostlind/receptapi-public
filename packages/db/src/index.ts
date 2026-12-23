import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "../drizzle/schema";

export * from "../drizzle/schema";
export { schema };

export type Db = NeonHttpDatabase<typeof schema>;

let cached: Db | null = null;
let cachedSql: NeonQueryFunction<false, false> | null = null;

/** True when a database connection string is configured. */
export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/**
 * Lazily constructed Drizzle client over the Neon HTTP driver.
 * Throws if DATABASE_URL is missing — callers in the web app should
 * check `hasDatabase()` first so builds without a DB don't crash.
 */
export function getDb(): Db {
  if (cached) return cached;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  cachedSql = neon(url);
  cached = drizzle(cachedSql, { schema });
  return cached;
}

/**
 * Raw Neon HTTP query function (same connection config as `getDb()`).
 * Needed for `sql.transaction([...])` and plain-text DDL in the migrate route.
 */
export function getSql(): NeonQueryFunction<false, false> {
  if (!cachedSql) getDb();
  return cachedSql as NeonQueryFunction<false, false>;
}

/** Proxy that defers construction until first use. */
export const db: Db = new Proxy({} as Db, {
  get(_target, prop) {
    const real = getDb() as unknown as Record<PropertyKey, unknown>;
    const value = real[prop];
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(real) : value;
  },
});
