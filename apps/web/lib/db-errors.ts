/**
 * Postgres error helpers. Drizzle wraps driver errors (DrizzleQueryError), so the
 * SQLSTATE can sit on the error itself or on its `cause`.
 */

export function pgCode(e: unknown): string | null {
  for (let cur: unknown = e, depth = 0; cur && depth < 4; depth++) {
    const o = cur as { code?: unknown; cause?: unknown };
    if (typeof o.code === "string" && /^[0-9A-Z]{5}$/.test(o.code)) return o.code;
    cur = o.cause;
  }
  return null;
}

/**
 * True when a query failed because a table does not exist yet (a migration has
 * not been run). Falls back to the message for drivers that drop the code.
 */
export function isMissingTable(e: unknown): boolean {
  if (pgCode(e) === "42P01") return true;
  for (let cur: unknown = e, depth = 0; cur && depth < 4; depth++) {
    const msg = cur instanceof Error ? cur.message : "";
    if (/relation "[^"]+" does not exist/i.test(msg)) return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
