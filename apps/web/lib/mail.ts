/**
 * Transactional e-mail via Resend's HTTP API (no SDK needed).
 *
 * Env:
 *   RESEND_API_KEY  – required to send. Without it every send is skipped
 *                     (logged) so the rest of the app keeps working.
 *   EMAIL_FROM      – sender, default "ReceptAPI <noreply@mail.receptapi.se>".
 *                     The domain must be verified in Resend.
 *
 * API keys are never put in e-mails: the plaintext only exists in the
 * buyer's browser. Mails carry links to /konto instead.
 */
import { CONTACT_EMAIL, SITE_URL } from "./site";

const DEFAULT_FROM = "ReceptAPI <noreply@mail.receptapi.se>";

export function mailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

type Mail = { to: string; subject: string; html: string; text: string; idempotencyKey?: string };

/** Sends one e-mail. Returns false (and logs) when mail is not configured; throws on API errors. */
export async function sendMail(mail: Mail): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.warn("[mail] RESEND_API_KEY saknas – hoppar över", mail.subject);
    return false;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      ...(mail.idempotencyKey ? { "idempotency-key": mail.idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM?.trim() || DEFAULT_FROM,
      to: [mail.to],
      reply_to: CONTACT_EMAIL,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Resend ${res.status}: ${body.slice(0, 300)}`);
  }
  return true;
}

const PLAN_NAMES: Record<string, string> = { free: "Free", indie: "Indie", pro: "Pro", business: "Business" };

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

/** Minimal, client-safe HTML layout (inline styles, no images). */
function layout(title: string, bodyHtml: string): string {
  return `<!doctype html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title></head>
<body style="margin:0;background:#f6f4ef;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1d1d1b">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
<p style="font-size:20px;font-weight:600;margin:0 0 24px">Recept<span style="color:#b3263a">API</span></p>
<div style="background:#fff;border:1px solid #e4e0d6;border-radius:8px;padding:28px">${bodyHtml}</div>
<p style="font-size:12px;color:#77736a;margin:20px 0 0">ReceptAPI · <a href="${SITE_URL}" style="color:#77736a">receptapi.se</a> · Svara på det här mejlet så når du oss.</p>
</div></body></html>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:24px 0"><a href="${esc(href)}" style="display:inline-block;background:#b3263a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600">${esc(label)}</a></p>`;
}

/** After a paid checkout. `claimUrl` reveals the key once; afterwards the buyer signs in on /konto. */
export function welcomeMail(input: { plan: string; dailyLimit: number; claimUrl: string; passwordUrl: string; days: number }) {
  const plan = PLAN_NAMES[input.plan] ?? input.plan;
  const limit = input.dailyLimit.toLocaleString("sv-SE");
  const kontoUrl = `${SITE_URL}/konto`;
  const subject = `Välkommen till ReceptAPI ${plan}`;
  const html = layout(
    subject,
    `<h1 style="font-size:22px;margin:0 0 12px">Tack för ditt köp!</h1>
<p style="margin:0 0 12px;line-height:1.5">Ditt abonnemang <strong>${esc(plan)}</strong> är aktivt: ${esc(limit)} anrop per dag, alla endpoints.</p>
<p style="margin:0 0 12px;line-height:1.5">Har du inte redan sparat din API-nyckel kan du hämta den här. Nyckeln visas en gång.</p>
${button(input.claimUrl, "Hämta API-nyckeln")}
<p style="margin:0 0 12px;line-height:1.5">Välj ett lösenord så kan du logga in på <a href="${kontoUrl}" style="color:#b3263a">receptapi.se/konto</a> och se förbrukning, skapa en ny nyckel, byta plan, säga upp eller ladda ner fakturor. Länken gäller i ${input.days} dagar.</p>
${button(input.passwordUrl, "Välj lösenord")}
<p style="margin:0;line-height:1.5">Kom igång: skicka nyckeln i headern <code>x-api-key</code>. Se <a href="${SITE_URL}/docs" style="color:#b3263a">dokumentationen</a>.</p>`,
  );
  const text = `Tack för ditt köp!

Ditt abonnemang ${plan} är aktivt: ${limit} anrop per dag.

Hämta API-nyckeln (visas en gång): ${input.claimUrl}

Välj lösenord (gäller i ${input.days} dagar): ${input.passwordUrl}
Logga sedan in på ${kontoUrl} för att se förbrukning, skapa ny nyckel, byta plan, säga upp eller ladda ner fakturor.

Dokumentation: ${SITE_URL}/docs
Frågor? Svara på mejlet eller skriv till ${CONTACT_EMAIL}.`;
  return { subject, html, text };
}

/** After a free key was created. */
export function freeKeyMail(input: { passwordUrl: string; days: number }) {
  const kontoUrl = `${SITE_URL}/konto`;
  const subject = "Din gratisnyckel till ReceptAPI";
  const html = layout(
    subject,
    `<h1 style="font-size:22px;margin:0 0 12px">Din gratisnyckel är skapad</h1>
<p style="margin:0 0 12px;line-height:1.5">Nyckeln visades på sidan när du skapade den. Vi sparar den inte i klartext, så den finns inte i det här mejlet.</p>
<p style="margin:0 0 12px;line-height:1.5">Välj ett lösenord för att logga in på <a href="${kontoUrl}" style="color:#b3263a">kontosidan</a>, där du ser förbrukningen och kan skapa en ny nyckel om du tappar bort den. Länken gäller i ${input.days} dagar.</p>
${button(input.passwordUrl, "Välj lösenord")}
<p style="margin:0;line-height:1.5">Free ger 100 anrop per dag och kräver attribution. Behöver du mer finns <a href="${SITE_URL}/priser" style="color:#b3263a">betalplaner</a>.</p>`,
  );
  const text = `Din gratisnyckel är skapad.

Nyckeln visades på sidan när du skapade den och finns inte i det här mejlet.

Välj lösenord för kontosidan (gäller i ${input.days} dagar): ${input.passwordUrl}
Där ser du förbrukningen och kan skapa en ny nyckel: ${kontoUrl}

Free: 100 anrop per dag, attribution krävs. Betalplaner: ${SITE_URL}/priser`;
  return { subject, html, text };
}

/** Link to choose or reset the password for /konto. */
export function passwordMail(url: string, minutes: number) {
  const subject = "Välj lösenord för ReceptAPI";
  const html = layout(
    subject,
    `<h1 style="font-size:22px;margin:0 0 12px">Välj lösenord</h1>
<p style="margin:0 0 12px;line-height:1.5">Klicka för att välja ett nytt lösenord till ditt konto. Länken fungerar en gång och gäller i ${minutes} minuter.</p>
${button(url, "Välj lösenord")}
<p style="margin:0;line-height:1.5;color:#77736a;font-size:14px">Bad du inte om det här kan du ignorera mejlet. Ditt nuvarande lösenord fortsätter att gälla.</p>`,
  );
  const text = `Välj lösenord för ReceptAPI:

${url}

Länken fungerar en gång och gäller i ${minutes} minuter. Bad du inte om det här kan du ignorera mejlet.`;
  return { subject, html, text };
}
