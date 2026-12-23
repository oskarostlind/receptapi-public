/**
 * POST /api/auth/login  { email, password }
 * Signs in with e-mail + password and sets the session cookie.
 * One generic error for unknown address / no password / wrong password.
 * Rate-limited per IP and per address.
 */
import { hasDatabase } from "@receptapi/db";
import { NextResponse } from "next/server";
import { authConfigured, createSessionValue, getAccount, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { burnPasswordCheck, MAX_PASSWORD_LENGTH, verifyPassword } from "@/lib/password";
import { clientIp, rateLimited, validEmail } from "@/lib/stripe";

export const dynamic = "force-dynamic";

const WRONG = "Fel e-post eller lösenord. Har du inget lösenord än? Välj \"Glömt eller inget lösenord\".";

export async function POST(req: Request) {
  if (!hasDatabase() || !authConfigured()) {
    return NextResponse.json({ error: "Inloggning är inte aktiverad just nu. Mejla oss så hjälper vi dig." }, { status: 503 });
  }
  if (rateLimited(`login-ip:${clientIp(req)}`, 20, 15 * 60 * 1000)) {
    return NextResponse.json({ error: "För många försök. Vänta en kvart." }, { status: 429 });
  }

  let body: { email?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ogiltig JSON" }, { status: 400 });
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!validEmail(email) || !password || password.length > MAX_PASSWORD_LENGTH) {
    return NextResponse.json({ error: "Ange e-post och lösenord." }, { status: 400 });
  }
  if (rateLimited(`login-email:${email}`, 10, 15 * 60 * 1000)) {
    return NextResponse.json({ error: "För många försök för den här adressen. Vänta en kvart." }, { status: 429 });
  }

  try {
    const account = await getAccount(email);
    if (!account?.passwordHash) {
      await burnPasswordCheck(password);
      return NextResponse.json({ error: WRONG }, { status: 401 });
    }
    if (!(await verifyPassword(password, account.passwordHash))) {
      return NextResponse.json({ error: WRONG }, { status: 401 });
    }
  } catch (e) {
    console.error("[auth/login]", e);
    return NextResponse.json({ error: "Något gick fel. Försök igen om en stund." }, { status: 500 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, createSessionValue(email), sessionCookieOptions);
  return res;
}
