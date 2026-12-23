/**
 * POST /api/account/password  { current?, password }  (signed in)
 * Changes the password of the signed-in account; `current` must match.
 * Accounts without a password set one through the mailed link instead
 * (POST /api/auth/reset), so only the inbox owner can choose it.
 * Other sessions are signed out.
 */
import { hasDatabase } from "@receptapi/db";
import { NextResponse } from "next/server";
import { createSessionValue, currentEmail, getAccount, SESSION_COOKIE, sessionCookieOptions, setPassword } from "@/lib/auth";
import { passwordProblem, verifyPassword } from "@/lib/password";
import { clientIp, rateLimited } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const email = await currentEmail();
  if (!email) return NextResponse.json({ error: "Logga in först." }, { status: 401 });
  if (!hasDatabase()) return NextResponse.json({ error: "Databasen är inte konfigurerad." }, { status: 503 });
  if (rateLimited(`pw-change:${email}:${clientIp(req)}`, 10, 15 * 60 * 1000)) {
    return NextResponse.json({ error: "För många försök. Vänta en kvart." }, { status: 429 });
  }

  let body: { current?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ogiltig JSON" }, { status: 400 });
  }
  const problem = passwordProblem(body.password);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  try {
    const account = await getAccount(email);
    if (!account?.passwordHash) {
      return NextResponse.json({ error: "Du har inget lösenord än. Välj ett via länken vi mejlar." }, { status: 409 });
    }
    const current = typeof body.current === "string" ? body.current : "";
    if (!(await verifyPassword(current, account.passwordHash))) {
      return NextResponse.json({ error: "Nuvarande lösenord stämmer inte." }, { status: 401 });
    }
    await setPassword(email, body.password as string);
  } catch (e) {
    console.error("[account/password]", e);
    return NextResponse.json({ error: "Något gick fel. Försök igen." }, { status: 500 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, createSessionValue(email), sessionCookieOptions);
  return res;
}
