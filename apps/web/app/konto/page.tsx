/**
 * /konto — the customer's account.
 *
 * ?session_id=cs_...  landing after Stripe Checkout: retrieves the session,
 *   makes sure the pending api_keys row exists (the webhook normally creates
 *   it; we also create it here so a slow webhook never blocks the buyer),
 *   then generates and shows the plaintext key exactly once.
 * signed in            dashboard: keys, status, usage, new key, password, Stripe portal.
 * otherwise            e-mail + password sign-in (password chosen via mailed link).
 */
import type { Metadata } from "next";
import Link from "next/link";
import { hasDatabase } from "@receptapi/db";
import { ChangePasswordForm, LoginForm, RotateKeyButton, SendPasswordLinkButton } from "@/components/account-forms";
import { KeyReveal } from "@/components/key-reveal";
import { ProjectForm } from "@/components/project-form";
import { accountKeys, type AccountKey } from "@/lib/account";
import { isAdminEmail } from "@/lib/admin";
import { currentEmail, getAccount } from "@/lib/auth";
import { googleConfigured, googleLink } from "@/lib/google";
import { getProject } from "@/lib/projects";
import { CONTACT_EMAIL, PLAN_LIMITS, SITE_URL, pageSeo } from "@/lib/site";
import {
  claimSubscriptionKey,
  ensureSubscriptionKey,
  getStripe,
  isPaidPlan,
  planForPriceId,
  type ClaimResult,
} from "@/lib/stripe";

export const metadata: Metadata = {
  title: "Ditt konto",
  description: "Hämta din API-nyckel efter köp.",
  robots: { index: false, follow: false },
  ...pageSeo("/konto"),
};

export const dynamic = "force-dynamic";

const PLAN_NAMES: Record<string, string> = { free: "Free", indie: "Indie", pro: "Pro", business: "Business" };

type View =
  | { kind: "no_session" }
  | { kind: "not_configured" }
  | { kind: "unpaid"; status: string }
  | { kind: "error"; message: string }
  | { kind: "pending" }
  | { kind: "claim"; result: ClaimResult };

async function resolve(sessionId: string | undefined): Promise<View> {
  if (!sessionId || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return { kind: "no_session" };
  const stripe = getStripe();
  if (!stripe || !hasDatabase()) return { kind: "not_configured" };

  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["subscription"] });
  } catch (e) {
    console.error("[konto] could not retrieve session", e);
    return { kind: "error", message: "Vi kunde inte hitta betalningen. Kontrollera länken eller kontakta oss." };
  }

  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") {
    return { kind: "unpaid", status: session.payment_status };
  }
  const sub = session.subscription;
  const subscriptionId = typeof sub === "string" ? sub : sub?.id;
  if (!subscriptionId) return { kind: "pending" };

  // Make sure the row exists even if the webhook has not arrived yet.
  const email = (session.metadata?.email ?? session.customer_details?.email ?? session.customer_email ?? "").toLowerCase();
  let plan = session.metadata?.plan;
  if (!isPaidPlan(plan) && typeof sub === "object" && sub) {
    plan = planForPriceId(sub.items.data[0]?.price?.id) ?? undefined;
  }
  if (isPaidPlan(plan) && email) {
    try {
      await ensureSubscriptionKey({
        email,
        plan,
        customerId: typeof session.customer === "string" ? session.customer : (session.customer?.id ?? null),
        subscriptionId,
        claimToken: session.id,
      });
    } catch (e) {
      console.error("[konto] ensureSubscriptionKey failed", e);
    }
  }

  try {
    const result = await claimSubscriptionKey(subscriptionId, session.id);
    if (result.state === "not_found") return { kind: "pending" };
    return { kind: "claim", result };
  } catch (e) {
    console.error("[konto] claim failed", e);
    return { kind: "error", message: "Något gick fel när nyckeln skulle skapas. Ladda om sidan eller kontakta oss." };
  }
}

type SearchParams = { session_id?: string; portal?: string; google?: string };

const GOOGLE_MESSAGES: Record<string, { text: string; ok?: boolean }> = {
  kopplat: { text: "Google-kontot är kopplat. Nu kan du logga in med Google.", ok: true },
  borttagen: { text: "Kopplingen till Google är borttagen.", ok: true },
  upptagen: { text: "Det Google-kontot är redan kopplat till en annan adress hos oss." },
  annan: { text: "Adressen är redan kopplad till ett annat Google-konto. Logga in med lösenord, eller med det Google-kontot." },
  overifierad: { text: "Google-kontot saknar en verifierad e-postadress. Logga in med e-post och lösenord i stället." },
  avbrutet: { text: "Inloggningen med Google avbröts." },
  forsok: { text: "För många försök. Vänta en kvart." },
  av: { text: "Inloggning med Google är inte aktiverad just nu." },
  fel: { text: "Något gick fel med Google-inloggningen. Försök igen." },
};

function GoogleNotice({ code }: { code?: string }) {
  const m = code ? GOOGLE_MESSAGES[code] : undefined;
  if (!m) return null;
  return <p className={`mt-4 text-sm ${m.ok ? "text-moss" : "text-accent"}`}>{m.text}</p>;
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-4 w-4" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

const googleBtn =
  "inline-flex items-center justify-center gap-2.5 rounded-md border border-line bg-bg px-4 py-2 font-medium text-ink hover:border-ink";

export default async function KontoPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const email = await currentEmail();

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <div className="flex items-start justify-between gap-4">
        <h1 className="text-4xl sm:text-5xl">Ditt konto</h1>
        {email ? (
          <form method="post" action="/api/auth/logout" className="pt-2">
            <button type="submit" className="text-sm text-muted hover:text-ink underline underline-offset-4">
              Logga ut
            </button>
          </form>
        ) : null}
      </div>
      {sp.session_id ? (
        <>
          <div className="mt-6 rounded-md border border-line bg-surface p-6">{render(await resolve(sp.session_id))}</div>
          {email ? (
            <p className="mt-6 text-muted">
              Du är inloggad som <strong>{email}</strong>.{" "}
              <Link href="/konto" className="text-accent underline underline-offset-4">Gå till kontoöversikten</Link> för
              förbrukning, ny nyckel och abonnemang.
            </p>
          ) : null}
        </>
      ) : email ? (
        <Dashboard email={email} portal={sp.portal} google={sp.google} />
      ) : (
        <SignIn google={sp.google} />
      )}
      <p className="mt-8 text-sm text-muted">
        Frågor? Mejla{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="text-accent underline underline-offset-4">{CONTACT_EMAIL}</a>.
      </p>
    </div>
  );
}

function SignIn({ google }: { google?: string }) {
  return (
    <div className="mt-6 rounded-md border border-line bg-surface p-6">
      <p className="font-display text-xl">Logga in</p>
      <p className="mt-2 text-muted">
        Logga in med e-postadressen du köpte eller skapade nyckeln med. Första gången väljer du lösenord via en länk vi mejlar.
      </p>
      <GoogleNotice code={google} />
      {googleConfigured() ? (
        <>
          <a href="/api/auth/google?mode=login" className={`mt-5 w-full ${googleBtn}`}>
            <GoogleIcon /> Fortsätt med Google
          </a>
          <p className="mt-2 text-xs text-muted">
            Samma adress som dina nycklar? Då kopplas Google till ditt befintliga konto automatiskt.
          </p>
          <div className="mt-5 flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-line" /> eller med e-post <span className="h-px flex-1 bg-line" />
          </div>
        </>
      ) : null}
      <LoginForm contactEmail={CONTACT_EMAIL} />
      <p className="mt-6 text-sm text-muted">
        Ingen nyckel än? Skapa en gratis eller köp en plan på{" "}
        <Link href="/priser" className="text-accent underline underline-offset-4">prissidan</Link>.
      </p>
    </div>
  );
}

const STATUS_LABELS: Record<string, { label: string; tone: string }> = {
  active: { label: "Aktiv", tone: "text-moss" },
  past_due: { label: "Betalning saknas", tone: "text-accent" },
  canceled: { label: "Avslutad", tone: "text-muted" },
};

async function Dashboard({ email, portal, google }: { email: string; portal?: string; google?: string }) {
  if (!hasDatabase()) {
    return (
      <div className="mt-6 rounded-md border border-line bg-surface p-6">
        <p className="text-muted">Kontot är inte tillgängligt just nu. Försök igen senare.</p>
      </div>
    );
  }
  let keys: AccountKey[] = [];
  try {
    keys = await accountKeys(email);
  } catch (e) {
    console.error("[konto] accountKeys failed", e);
    return (
      <div className="mt-6 rounded-md border border-line bg-surface p-6">
        <p className="text-muted">Kunde inte läsa kontot just nu. Ladda om sidan om en stund.</p>
      </div>
    );
  }
  const hasPaid = keys.some((k) => k.hasSubscription);
  const hasPassword = Boolean((await getAccount(email).catch(() => null))?.passwordHash);
  const linked = googleConfigured() ? await googleLink(email).catch(() => null) : null;
  // null before migration 0010: then the card and the prompt are hidden.
  const projectRes = await getProject(email);
  const project = projectRes.migrated ? projectRes.project : null;
  const askProject = projectRes.migrated && !project;

  return (
    <>
      <p className="mt-3 text-muted">
        Inloggad som <strong className="text-ink">{email}</strong>
        {isAdminEmail(email) ? (
          <>
            {" · "}
            <Link href="/konto/admin" className="text-accent underline underline-offset-4">Adminpanel</Link>
          </>
        ) : null}
      </p>

      {askProject ? (
        <div className="mt-4 rounded-md border border-line bg-surface p-4 text-sm">
          <p className="font-medium">Berätta gärna vad du bygger</p>
          <p className="mt-1 text-muted">
            Vi är nyfikna på vad ReceptAPI används till. Fyll gärna i <a href="#projekt" className="text-accent underline underline-offset-4">Ditt projekt</a>{" "}
            nedan – helt frivilligt.
          </p>
        </div>
      ) : null}

      <GoogleNotice code={google} />

      {portal === "error" ? (
        <p className="mt-4 text-sm text-accent">Kunde inte öppna abonnemangshanteringen. Försök igen eller mejla oss.</p>
      ) : null}
      {portal === "none" ? (
        <p className="mt-4 text-sm text-accent">Du har inget betalt abonnemang att hantera.</p>
      ) : null}

      {keys.length === 0 ? (
        <div className="mt-6 rounded-md border border-line bg-surface p-6">
          <p className="text-muted">
            Det finns inga nycklar på den här adressen. Skapa en på{" "}
            <Link href="/priser" className="text-accent underline underline-offset-4">prissidan</Link>.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {keys.map((k) => (
            <KeyCard key={k.id} k={k} />
          ))}
        </div>
      )}

      {projectRes.migrated ? (
        <div id="projekt" className="mt-6 scroll-mt-20 rounded-md border border-line bg-surface p-6">
          <p className="font-display text-xl">Ditt projekt</p>
          <p className="mt-2 text-muted">Vad använder du ReceptAPI till? Helt frivilligt, och uppgifterna syns bara för oss.</p>
          <ProjectForm
            initial={project ? { projectName: project.projectName, website: project.website, description: project.description } : null}
          />
        </div>
      ) : null}

      <div className="mt-6 rounded-md border border-line bg-surface p-6">
        <p className="font-display text-xl">Lösenord</p>
        {hasPassword ? (
          <>
            <p className="mt-2 text-muted">Du loggar in med {email} och ditt lösenord.</p>
            <ChangePasswordForm email={email} />
          </>
        ) : (
          <>
            <p className="mt-2 text-muted">
              Du har inget lösenord än. Välj ett via länken i välkomstmejlet, eller få en ny länk här, så kan du logga in
              från andra enheter.
            </p>
            <SendPasswordLinkButton email={email} />
          </>
        )}
      </div>

      {googleConfigured() ? (
        <div className="mt-6 rounded-md border border-line bg-surface p-6">
          <p className="font-display text-xl">Google</p>
          {linked ? (
            <>
              <p className="mt-2 text-muted">
                Kopplat till <strong className="text-ink">{linked.email ?? "ett Google-konto"}</strong>
                {linked.linkedAt
                  ? ` sedan ${linked.linkedAt.toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" })}`
                  : ""}
                . Du kan logga in med Google{hasPassword ? " eller med lösenord" : ""}.
              </p>
              <form method="post" action="/api/account/google" className="mt-4">
                <button type="submit" className="text-sm text-muted hover:text-ink underline underline-offset-4">
                  Ta bort kopplingen
                </button>
              </form>
            </>
          ) : (
            <>
              <p className="mt-2 text-muted">
                Koppla ett Google-konto så loggar du in med ett klick. Det kan vara en annan adress än {email}; nycklarna
                ligger kvar på den här.
              </p>
              <a href="/api/auth/google?mode=link" className={`mt-4 ${googleBtn}`}>
                <GoogleIcon /> Koppla Google-konto
              </a>
            </>
          )}
        </div>
      ) : null}

      <div className="mt-6 rounded-md border border-line bg-surface p-6">
        <p className="font-display text-xl">Abonnemang och fakturor</p>
        {hasPaid ? (
          <>
            <p className="mt-2 text-muted">
              Byt plan, säg upp, uppdatera kort, faktureringsadress eller momsnummer och ladda ner fakturor hos Stripe.
              Uppsägning gäller vid periodens slut.
            </p>
            <form method="post" action="/api/account/portal" className="mt-4">
              <button
                type="submit"
                className="inline-flex rounded-md bg-accent text-accent-ink px-4 py-2 font-medium hover:opacity-90"
              >
                Hantera abonnemang
              </button>
            </form>
          </>
        ) : (
          <p className="mt-2 text-muted">
            Du har Free. Behöver du fler anrop eller vill slippa attribution?{" "}
            <Link href="/priser" className="text-accent underline underline-offset-4">Se planerna</Link>.
          </p>
        )}
      </div>
    </>
  );
}

function KeyCard({ k }: { k: AccountKey }) {
  const status = STATUS_LABELS[k.status] ?? STATUS_LABELS.active;
  const inactive = !k.active || k.status !== "active";
  const pct = Math.min(100, Math.round((k.usedToday / Math.max(1, k.dailyLimit)) * 100));
  return (
    <div className="rounded-md border border-line bg-surface p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-display text-xl">
          {PLAN_NAMES[k.plan] ?? k.plan}
          <span className={`ml-3 text-sm font-sans ${status.tone}`}>{inactive && k.status === "active" ? "Inaktiv" : status.label}</span>
        </p>
        <p className="text-sm text-muted">
          Skapad {k.createdAt.toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" })}
        </p>
      </div>
      <p className="mt-3 text-sm">
        Nyckel:{" "}
        {k.pending ? (
          <span className="text-accent">inte hämtad än</span>
        ) : (
          <code className="font-mono bg-surface-2 px-1.5 py-0.5 rounded">{k.keyPrefix}…</code>
        )}
      </p>
      <div className="mt-4">
        <div className="flex justify-between text-sm text-muted">
          <span>
            I dag: {k.usedToday.toLocaleString("sv-SE")} av {k.dailyLimit.toLocaleString("sv-SE")} anrop
          </span>
          <span>30 dagar: {k.used30d.toLocaleString("sv-SE")}</span>
        </div>
        <div className="mt-1.5 h-2 rounded bg-surface-2 overflow-hidden" aria-hidden>
          <div className={`h-full ${pct >= 90 ? "bg-accent" : "bg-moss"}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
      {k.status === "past_due" ? (
        <p className="mt-3 text-sm text-accent">
          Senaste betalningen gick inte igenom, så nyckeln är pausad. Uppdatera kortet under Hantera abonnemang.
        </p>
      ) : null}
      {k.status === "canceled" ? (
        <p className="mt-3 text-sm text-muted">Abonnemanget är avslutat och nyckeln fungerar inte längre.</p>
      ) : (
        <RotateKeyButton keyId={k.id} pending={k.pending} />
      )}
    </div>
  );
}

function render(view: View) {
  switch (view.kind) {
    case "no_session":
      return (
        <>
          <p className="font-display text-xl">Ingen betalning att visa</p>
          <p className="mt-2 text-muted">
            Den här sidan öppnas automatiskt efter ett köp på <Link href="/priser" className="text-accent underline underline-offset-4">prissidan</Link>.
          </p>
        </>
      );
    case "not_configured":
      return (
        <>
          <p className="font-display text-xl">Betalning ej aktiverad ännu</p>
          <p className="mt-2 text-muted">Kontakta oss så ordnar vi en nyckel manuellt.</p>
        </>
      );
    case "unpaid":
      return (
        <>
          <p className="font-display text-xl">Betalningen är inte slutförd</p>
          <p className="mt-2 text-muted">
            Status från Stripe: <code>{view.status}</code>. Slutför betalningen i Stripe, eller gör om köpet från{" "}
            <Link href="/priser" className="text-accent underline underline-offset-4">prissidan</Link>. Ingen nyckel har skapats.
          </p>
        </>
      );
    case "pending":
      return (
        <>
          <p className="font-display text-xl">Betalningen är registrerad</p>
          <p className="mt-2 text-muted">Nyckeln skapas just nu. Ladda om sidan om några sekunder.</p>
        </>
      );
    case "error":
      return (
        <>
          <p className="font-display text-xl">Något gick fel</p>
          <p className="mt-2 text-muted">{view.message}</p>
        </>
      );
    case "claim": {
      const r = view.result;
      if (r.state === "claimed") {
        return (
          <>
            <p className="font-display text-xl">Tack! Här är din API-nyckel</p>
            <p className="mt-2 text-muted">
              Plan <strong>{PLAN_NAMES[r.plan] ?? r.plan}</strong>, {r.dailyLimit.toLocaleString("sv-SE")} anrop per dag. Kvittot kommer
              från Stripe till din e-post.
            </p>
            <KeyReveal apiKey={r.plaintext} />
            <p className="mt-6 text-sm text-muted">
              Skicka nyckeln i headern <code>x-api-key</code>. Se <Link href="/docs" className="text-accent underline underline-offset-4">dokumentationen</Link>.
            </p>
            <pre className="mt-3 bg-code-bg text-code-ink rounded-md p-4 text-[13px] font-mono overflow-x-auto">
              {`curl -s -H "x-api-key: ${r.plaintext}" "${SITE_URL}/api/v1/recipes?limit=5"`}
            </pre>
          </>
        );
      }
      if (r.state === "already_claimed") {
        return (
          <>
            <p className="font-display text-xl">Nyckeln är redan hämtad</p>
            <p className="mt-2 text-muted">
              Plan <strong>{PLAN_NAMES[r.plan] ?? r.plan}</strong> ({PLAN_LIMITS[r.plan].toLocaleString("sv-SE")} anrop/dag). Nyckeln som
              börjar med <code>{r.keyPrefix}…</code> visades{" "}
              {r.claimedAt ? r.claimedAt.toLocaleString("sv-SE", { timeZone: "Europe/Stockholm" }) : "tidigare"} och kan inte visas igen, eftersom vi
              bara lagrar en hash. Har du tappat bort den? Mejla oss så utfärdar vi en ny.
            </p>
          </>
        );
      }
      return null;
    }
  }
}
