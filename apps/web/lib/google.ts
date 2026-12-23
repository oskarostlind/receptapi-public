/**
 * "Fortsätt med Google" for /konto (OpenID Connect, authorization code + PKCE).
 *
 * - GET /api/auth/google?mode=login|link starts the flow. state, nonce and the
 *   PKCE verifier travel in a short-lived signed, httpOnly cookie.
 * - GET /api/auth/google/callback exchanges the code at Google's token endpoint
 *   (server to server over TLS, so the ID token's signature need not be checked
 *   again, OIDC Core §3.1.3.7) and checks iss, aud, exp and nonce.
 * - Sign-in: linked google_sub → that account; otherwise a verified Google
 *   address that matches an account or key owner is linked automatically;
 *   otherwise a new account (no keys) is created for the address.
 * - Link (signed in): stores google_sub on the current account.
 *
 * Env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET. Without them the button is hidden
 * and the routes answer 503.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { accounts, getDb } from "@receptapi/db";
import { sha256 } from "./api";
import { SITE_URL } from "./site";

export const OAUTH_COOKIE = "rapi_oauth";
const OAUTH_MINUTES = 10;
export const GOOGLE_REDIRECT_PATH = "/api/auth/google/callback";

export type GoogleMode = "login" | "link";

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

function redirectUri(): string {
  return `${SITE_URL}${GOOGLE_REDIRECT_PATH}`;
}

function cookieKey(): string {
  const s = process.env.AUTH_SECRET?.trim() || process.env.ADMIN_TOKEN || "";
  return sha256(`receptapi-oauth:${s}`);
}

type FlowState = { state: string; nonce: string; verifier: string; mode: GoogleMode; exp: number };

function signState(f: FlowState): string {
  const payload = Buffer.from(JSON.stringify(f)).toString("base64url");
  const sig = createHmac("sha256", cookieKey()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function readFlowCookie(value: string | undefined): FlowState | null {
  if (!value) return null;
  const [payload, sig] = value.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", cookieKey()).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const f = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as FlowState;
    if (!f.state || !f.nonce || !f.verifier || f.exp * 1000 < Date.now()) return null;
    if (f.mode !== "login" && f.mode !== "link") return null;
    return f;
  } catch {
    return null;
  }
}

export const flowCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "lax" as const,
  path: "/api/auth/google",
  maxAge: OAUTH_MINUTES * 60,
};

/** Builds Google's authorize URL and the cookie value that proves the callback is ours. */
export function startFlow(mode: GoogleMode, loginHint?: string): { url: string; cookie: string } {
  const verifier = randomBytes(32).toString("base64url");
  const flow: FlowState = {
    state: randomBytes(16).toString("base64url"),
    nonce: randomBytes(16).toString("base64url"),
    verifier,
    mode,
    exp: Math.floor(Date.now() / 1000) + OAUTH_MINUTES * 60,
  };
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: "openid email",
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  if (loginHint) params.set("login_hint", loginHint);
  return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`, cookie: signState(flow) };
}

export type GoogleIdentity = { sub: string; email: string | null; emailVerified: boolean };

/** Exchanges the code and returns the verified identity, or throws. */
export async function finishFlow(code: string, flow: FlowState): Promise<GoogleIdentity> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
      code_verifier: flow.verifier,
    }),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!res.ok || !json.id_token) throw new Error(`token endpoint: ${res.status} ${json.error ?? ""}`);

  const part = json.id_token.split(".")[1];
  if (!part) throw new Error("id_token saknar payload");
  const claims = JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as {
    iss?: string;
    aud?: string | string[];
    exp?: number;
    nonce?: string;
    sub?: string;
    email?: string;
    email_verified?: boolean | string;
  };
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") throw new Error("fel iss");
  if (!aud.includes(process.env.GOOGLE_CLIENT_ID!.trim())) throw new Error("fel aud");
  if (!claims.exp || claims.exp * 1000 < Date.now()) throw new Error("id_token har gått ut");
  if (claims.nonce !== flow.nonce) throw new Error("fel nonce");
  if (!claims.sub) throw new Error("sub saknas");
  return {
    sub: claims.sub,
    email: claims.email ? claims.email.trim().toLowerCase() : null,
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
  };
}

export async function accountByGoogleSub(sub: string) {
  const [row] = await getDb()
    .select({ id: accounts.id, email: accounts.email })
    .from(accounts)
    .where(eq(accounts.googleSub, sub))
    .limit(1);
  return row ?? null;
}

/** Links a Google identity to the account for `email`, creating the account row if needed. */
export async function linkGoogle(email: string, id: GoogleIdentity): Promise<void> {
  const now = new Date();
  await getDb()
    .insert(accounts)
    .values({ email, googleSub: id.sub, googleEmail: id.email, googleLinkedAt: now })
    .onConflictDoUpdate({
      target: accounts.email,
      set: { googleSub: id.sub, googleEmail: id.email, googleLinkedAt: now },
    });
}

export async function unlinkGoogle(email: string): Promise<void> {
  await getDb()
    .update(accounts)
    .set({ googleSub: null, googleEmail: null, googleLinkedAt: null })
    .where(eq(accounts.email, email));
}

export async function googleLink(email: string): Promise<{ email: string | null; linkedAt: Date | null } | null> {
  const [row] = await getDb()
    .select({ sub: accounts.googleSub, email: accounts.googleEmail, linkedAt: accounts.googleLinkedAt })
    .from(accounts)
    .where(eq(accounts.email, email))
    .limit(1);
  return row?.sub ? { email: row.email, linkedAt: row.linkedAt } : null;
}
