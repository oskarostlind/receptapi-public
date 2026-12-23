/**
 * Auth för GET /api/stats (Mission Control). Header: authorization: Bearer <STATS_TOKEN>.
 * Egen hemlighet, skild från ADMIN_TOKEN (portalens token ska inte kunna skapa nycklar).
 * Mönster från lib/admin.ts#adminAuthorized. Saknad STATS_TOKEN → alltid nej (fail closed).
 */
import { timingSafeEqual } from "node:crypto";

let warnedMissing = false;

export function statsAuthorized(req: Request): boolean {
  const token = process.env.STATS_TOKEN;
  if (!token) {
    if (!warnedMissing) {
      warnedMissing = true;
      console.warn("[stats] STATS_TOKEN saknas – /api/stats svarar 401");
    }
    return false;
  }
  const header = req.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;
  const provided = Buffer.from(header.slice(7));
  const expected = Buffer.from(token);
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}
