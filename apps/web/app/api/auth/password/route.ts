/**
 * POST /api/auth/password  { token, password }
 * Sets the password from a mailed one-time link, signs out every other
 * session and signs this browser in.
 */
import { hasDatabase } from "@receptapi/db";
import { NextResponse } from "next/server";
import { consumePasswordToken, createSessionValue, SESSION_COOKIE, sessionCookieOptions, setPassword } from "@/lib/auth";
import { passwordProblem } from "@/lib/password";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!hasDatabase()) return NextResponse.json({ error: "Databasen är inte konfigurerad." }, { status: 503 });

  let body: { token?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ogiltig JSON" }, { status: 400 });
  }
  const problem = passwordProblem(body.password);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  const token = typeof body.token === "string" ? body.token : "";

  try {
    const email = await consumePasswordToken(token);
    if (!email) {
      return NextResponse.json(
        { error: "Länken har gått ut eller redan använts. Begär en ny på kontosidan." },
        { status: 410 },
      );
    }
    await setPassword(email, body.password as string);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, createSessionValue(email), sessionCookieOptions);
    return res;
  } catch (e) {
    console.error("[auth/password]", e);
    return NextResponse.json({ error: "Något gick fel. Försök igen." }, { status: 500 });
  }
}
