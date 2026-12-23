/**
 * POST /api/auth/reset  { email }
 * Mails a one-time "choose password" link (first time or forgotten) if the
 * address owns a key. Always answers the same way so it cannot be used to
 * probe which addresses are customers.
 */
import { hasDatabase } from "@receptapi/db";
import { NextResponse } from "next/server";
import { authConfigured, createPasswordToken, hasKeys, RESET_TOKEN_MINUTES } from "@/lib/auth";
import { mailConfigured, passwordMail, sendMail } from "@/lib/mail";
import { SITE_URL } from "@/lib/site";
import { clientIp, rateLimited, validEmail } from "@/lib/stripe";

export const dynamic = "force-dynamic";

const SENT = {
  ok: true,
  message: "Om adressen har ett konto hos oss skickar vi en länk för att välja lösenord. Kolla inkorgen (och skräpposten).",
};

export async function POST(req: Request) {
  if (!hasDatabase() || !authConfigured() || !mailConfigured()) {
    return NextResponse.json({ error: "Det går inte att skicka länkar just nu. Mejla oss så hjälper vi dig." }, { status: 503 });
  }
  if (rateLimited(`reset-ip:${clientIp(req)}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "För många försök. Vänta en stund." }, { status: 429 });
  }

  let body: { email?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ogiltig JSON" }, { status: 400 });
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!validEmail(email)) return NextResponse.json({ error: "Ange en giltig e-postadress." }, { status: 400 });

  // Per-address limit: answer as if sent, but do not mail again.
  if (rateLimited(`reset-email:${email}`, 3, 15 * 60 * 1000)) return NextResponse.json(SENT);

  try {
    if (await hasKeys(email)) {
      const token = await createPasswordToken(email, RESET_TOKEN_MINUTES);
      const url = `${SITE_URL}/konto/losenord?token=${encodeURIComponent(token)}`;
      await sendMail({ to: email, ...passwordMail(url, RESET_TOKEN_MINUTES) });
    }
  } catch (e) {
    console.error("[auth/reset]", e);
    return NextResponse.json({ error: "Kunde inte skicka länken just nu. Försök igen om en stund." }, { status: 502 });
  }
  return NextResponse.json(SENT);
}
