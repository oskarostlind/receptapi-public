/**
 * Signerade bildadresser (skrapskydd för receptbilderna).
 *
 *   /bilder/<fil>?k=<nyckel-id>&e=<utgång, epoksekunder>&sig=<base64url>&v=<version>
 *
 * sig = base64url( HMAC-SHA256(IMAGE_SIGNING_SECRET, "receptapi-img-v1\n<fil>\n<k>\n<e>") ), 16 byte.
 * `v` (cache-brytare) ingår inte i signaturen. Filnamnet bär varianten
 * (<slug>.webp = stor, <slug>-thumb.webp = miniatyr), så signaturen gäller bara den varianten.
 *
 * Utgången ligger i fasta 30-dagarsfönster: samma nyckel får SAMMA adress för en bild
 * under hela fönstret (bra för CDN- och klientcache). Adressen gäller 30–60 dagar.
 * Saknas IMAGE_SIGNING_SECRET skapas inga signerade adresser och alla sig-anrop avvisas.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const SIG_BYTES = 16;
export const WINDOW_SECONDS = 30 * 24 * 3600;
const DOMAIN = "receptapi-img-v1";

export function signingSecret(): string | null {
  const s = process.env.IMAGE_SIGNING_SECRET?.trim();
  return s && s.length >= 16 ? s : null;
}

/** Utgång (epoksekunder) för en adress som skapas vid `nowMs`: slutet på innevarande fönster + ett fönster. */
export function expiryFor(nowMs: number = Date.now()): number {
  const now = Math.floor(nowMs / 1000);
  return (Math.floor(now / WINDOW_SECONDS) + 1) * WINDOW_SECONDS + WINDOW_SECONDS;
}

export function signingString(fil: string, k: number, e: number): string {
  return `${DOMAIN}\n${fil}\n${k}\n${e}`;
}

function mac(secret: string, fil: string, k: number, e: number): Buffer {
  return createHmac("sha256", secret).update(signingString(fil, k, e)).digest();
}

/** Signaturen (base64url) eller null om hemligheten saknas. */
export function signImage(fil: string, k: number, e: number, secret: string | null = signingSecret()): string | null {
  if (!secret) return null;
  return mac(secret, fil, k, e).subarray(0, SIG_BYTES).toString("base64url");
}

export type SigCheck = { ok: true; k: number; e: number } | { ok: false; reason: "no_secret" | "malformed" | "bad_signature" | "expired" };

/** Validerar sig/k/e för en fil. Kastar aldrig. Slår inte upp nyckeln (det gör rutten). */
export function verifyImage(
  fil: string,
  sp: URLSearchParams,
  nowMs: number = Date.now(),
  secret: string | null = signingSecret(),
): SigCheck {
  if (!secret) return { ok: false, reason: "no_secret" };
  const kRaw = sp.get("k") ?? "";
  const eRaw = sp.get("e") ?? "";
  const sig = sp.get("sig") ?? "";
  if (!/^\d{1,9}$/.test(kRaw) || !/^\d{1,12}$/.test(eRaw) || !/^[A-Za-z0-9_-]{22,64}$/.test(sig)) {
    return { ok: false, reason: "malformed" };
  }
  const k = Number(kRaw);
  const e = Number(eRaw);
  const given = Buffer.from(sig, "base64url");
  if (given.length < SIG_BYTES || given.length > 32) return { ok: false, reason: "malformed" };
  const expected = mac(secret, fil, k, e).subarray(0, given.length);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: "bad_signature" };
  if (e <= Math.floor(nowMs / 1000)) return { ok: false, reason: "expired" };
  return { ok: true, k, e };
}
