/**
 * Customer sign-in for /konto: e-mail + password.
 *
 * - Accounts live in `accounts`; an account sees every key with the same
 *   owner_email. A password can only be set via a mailed one-time link
 *   (`login_tokens`, only the sha256 is stored) or right after checkout
 *   when no password exists yet, so the inbox owner controls the account.
 * - A session is a signed cookie "<base64url(email)>.<expires>.<hmac>".
 *   The HMAC key is AUTH_SECRET, or derived from ADMIN_TOKEN when that is
 *   not set. Sessions issued before the last password change are rejected.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import { accounts, apiKeys, getDb, loginTokens } from "@receptapi/db";
import { sha256 } from "./api";
import { hashPassword } from "./password";

export const SESSION_COOKIE = "rapi_session";
export const SESSION_DAYS = 30;
/** Validity of a "set/reset password" link requested from /konto. */
export const RESET_TOKEN_MINUTES = 60;
/** Validity of the "choose your password" link in welcome mails. */
export const WELCOME_TOKEN_DAYS = 7;

function secret(): string | null {
  const s = process.env.AUTH_SECRET?.trim();
  if (s) return s;
  const admin = process.env.ADMIN_TOKEN;
  return admin ? sha256(`receptapi-session:${admin}`) : null;
}

export function authConfigured(): boolean {
  return secret() !== null;
}

function sign(payload: string, key: string): string {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

/** Builds the cookie value for a session. */
export function createSessionValue(email: string, now = Date.now()): string {
  const key = secret();
  if (!key) throw new Error("AUTH_SECRET/ADMIN_TOKEN saknas");
  const exp = Math.floor(now / 1000) + SESSION_DAYS * 24 * 3600;
  const payload = `${Buffer.from(email, "utf8").toString("base64url")}.${exp}`;
  return `${payload}.${sign(payload, key)}`;
}

/** Returns e-mail and issue time of a valid, unexpired session value, else null. */
export function verifySessionValue(value: string | undefined, now = Date.now()): { email: string; issuedAt: number } | null {
  const key = secret();
  if (!key || !value) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [emailB64, expStr, sig] = parts;
  const expected = sign(`${emailB64}.${expStr}`, key);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp * 1000 < now) return null;
  const email = Buffer.from(emailB64, "base64url").toString("utf8");
  if (!email) return null;
  return { email, issuedAt: (exp - SESSION_DAYS * 24 * 3600) * 1000 };
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_DAYS * 24 * 3600,
};

export const clearedSessionCookie = { ...sessionCookieOptions, maxAge: 0 };

/** E-mail of the signed-in customer (server components and route handlers). */
export async function currentEmail(): Promise<string | null> {
  const jar = await cookies();
  const session = verifySessionValue(jar.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const account = await getAccount(session.email).catch(() => null);
  // 1 s slack: the session set in the same request as a password change must survive.
  if (account?.passwordChangedAt && account.passwordChangedAt.getTime() - 1000 > session.issuedAt) return null;
  return session.email;
}

export async function getAccount(email: string) {
  const [row] = await getDb()
    .select({
      id: accounts.id,
      passwordHash: accounts.passwordHash,
      passwordChangedAt: accounts.passwordChangedAt,
      googleSub: accounts.googleSub,
    })
    .from(accounts)
    .where(eq(accounts.email, email))
    .limit(1);
  return row ?? null;
}

/** Creates the account if needed and sets its password (signs out other sessions). */
export async function setPassword(email: string, password: string): Promise<void> {
  const passwordHash = await hashPassword(password);
  const now = new Date();
  await getDb()
    .insert(accounts)
    .values({ email, passwordHash, passwordChangedAt: now })
    .onConflictDoUpdate({ target: accounts.email, set: { passwordHash, passwordChangedAt: now } });
}

/** True when the address owns at least one real (non-anonymous) key. */
export async function hasKeys(email: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: apiKeys.id })
    .from(apiKeys)
    .where(and(eq(apiKeys.ownerEmail, email), ne(apiKeys.keyPrefix, "anon")))
    .limit(1);
  return Boolean(row);
}

/** Creates a one-time set-password token and returns its plaintext. */
export async function createPasswordToken(email: string, minutes: number): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await getDb()
    .insert(loginTokens)
    .values({
      email,
      tokenHash: sha256(`login:${token}`),
      expiresAt: new Date(Date.now() + minutes * 60 * 1000),
    });
  return token;
}

/** E-mail of a valid, unused token without consuming it (for rendering the form). */
export async function peekPasswordToken(token: string): Promise<string | null> {
  if (!token || token.length > 200) return null;
  const [row] = await getDb()
    .select({ email: loginTokens.email })
    .from(loginTokens)
    .where(
      and(
        eq(loginTokens.tokenHash, sha256(`login:${token}`)),
        isNull(loginTokens.usedAt),
        gt(loginTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return row?.email ?? null;
}

/** Marks a token used and returns its e-mail, or null if unknown/expired/used. Single-use even under races. */
export async function consumePasswordToken(token: string): Promise<string | null> {
  if (!token || token.length > 200) return null;
  const [row] = await getDb()
    .update(loginTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(loginTokens.tokenHash, sha256(`login:${token}`)),
        isNull(loginTokens.usedAt),
        gt(loginTokens.expiresAt, new Date()),
      ),
    )
    .returning({ email: loginTokens.email });
  return row?.email ?? null;
}
