"use client";

import { useState, type FormEvent } from "react";
import { KeyReveal } from "./key-reveal";

// Same limits as lib/projects.ts (validated again on the server).
const NAME_MAX = 80;
const WEBSITE_MAX = 200;
const DESC_MAX = 500;

type Props = {
  plan: "free" | "indie" | "pro" | "business";
  label: string;
  featured?: boolean;
  contactEmail: string;
  contactSubject: string;
};

type State =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "error"; message: string }
  | { kind: "unavailable" }
  | { kind: "free_key"; key: string };

/**
 * CTA for a pricing tier.
 * - Paid plans: one click → /api/billing/checkout → Stripe Checkout, which asks
 *   for the e-mail itself (prefilled when signed in). No form on our side.
 * - Free: e-mail (the key is tied to an address) and what you are building
 *   (project name, website, description; all optional) → key shown once.
 */
export function PlanCta({ plan, label, featured, contactEmail, contactSubject }: Props) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [projectName, setProjectName] = useState("");
  const [website, setWebsite] = useState("");
  const [description, setDescription] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const isFree = plan === "free";

  const btn = featured ? "bg-accent text-accent-ink hover:opacity-90" : "border border-line hover:bg-surface-2";
  const mailto = `mailto:${contactEmail}?subject=${encodeURIComponent(contactSubject)}`;
  const busy = state.kind === "busy";

  async function go(body: Record<string, string>) {
    setState({ kind: "busy" });
    try {
      const res = await fetch(isFree ? "/api/keys/free" : "/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.status === 503) {
        setState({ kind: "unavailable" });
        return;
      }
      const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string; data?: { key?: string } };
      if (!res.ok) {
        setState({ kind: "error", message: json.error ?? "Något gick fel. Försök igen." });
        return;
      }
      if (isFree) {
        if (json.data?.key) setState({ kind: "free_key", key: json.data.key });
        else setState({ kind: "error", message: "Oväntat svar från servern." });
        return;
      }
      if (json.url) {
        // Keep the busy state while the browser leaves for Stripe.
        window.location.assign(json.url);
        return;
      }
      setState({ kind: "error", message: "Oväntat svar från servern." });
    } catch {
      setState({ kind: "error", message: "Nätverksfel. Försök igen." });
    }
  }

  function submitFree(e: FormEvent) {
    e.preventDefault();
    void go({ email, project_name: projectName, website, description });
  }

  if (state.kind === "free_key") {
    return (
      <div className="mt-6">
        <p className="text-sm font-medium">Din gratisnyckel:</p>
        <KeyReveal apiKey={state.key} />
      </div>
    );
  }

  if (state.kind === "unavailable") {
    return (
      <div className="mt-6 text-sm">
        <p className="text-muted">Betalning ej aktiverad ännu – kontakta oss så ordnar vi det manuellt.</p>
        <a href={mailto} className={`mt-3 inline-flex justify-center rounded-md px-4 py-2 font-medium ${btn}`}>
          Kontakta oss
        </a>
      </div>
    );
  }

  const error = state.kind === "error" ? <p role="alert" className="text-sm text-accent">{state.message}</p> : null;

  // Paid plans: straight to Stripe.
  if (!isFree) {
    return (
      <div className="mt-6 space-y-2">
        <button
          type="button"
          onClick={() => void go({ plan })}
          disabled={busy}
          aria-busy={busy}
          className={`w-full inline-flex items-center justify-center gap-2 rounded-md px-4 py-2.5 font-medium transition disabled:opacity-70 ${btn}`}
        >
          {busy ? (
            <>
              <Spinner />
              Öppnar kassan…
            </>
          ) : (
            <>
              {label}
              <span aria-hidden>→</span>
            </>
          )}
        </button>
        {error}
        <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
          <LockIcon />
          Säker betalning via Stripe · ingen bindningstid
        </p>
      </div>
    );
  }

  // Free: e-mail + what you are building.
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`mt-6 w-full inline-flex justify-center rounded-md px-4 py-2.5 font-medium transition ${btn}`}
      >
        {label}
      </button>
    );
  }

  return (
    <form onSubmit={submitFree} className="mt-6 space-y-2">
      <label className="block text-sm">
        <span className="sr-only">E-post</span>
        <input
          type="email"
          required
          autoFocus
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="din@epost.se"
          className={inputCls}
        />
      </label>
      <p className="pt-2 text-left text-sm">
        Berätta gärna vad du bygger <span className="text-muted">(valfritt)</span>
      </p>
      <p className="text-left text-xs text-muted">Det hjälper oss att göra API:t bättre. Uppgifterna syns bara för oss.</p>
      <label className="block text-sm text-left">
        <span className="text-muted">Projekt- eller appnamn</span>
        <input
          type="text"
          maxLength={NAME_MAX}
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          placeholder="Min receptapp"
          className={`mt-1 ${inputCls}`}
        />
      </label>
      <label className="block text-sm text-left">
        <span className="text-muted">Hemsida, domän eller länk till appen</span>
        <input
          type="text"
          inputMode="url"
          autoComplete="url"
          maxLength={WEBSITE_MAX}
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          placeholder="minapp.se"
          className={`mt-1 ${inputCls}`}
        />
      </label>
      <label className="block text-sm text-left">
        <span className="text-muted">Vad bygger du?</span>
        <textarea
          maxLength={DESC_MAX}
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="T.ex. en app för veckomenyer med inköpslista"
          className={`mt-1 resize-y ${inputCls}`}
        />
      </label>
      <button
        type="submit"
        disabled={busy}
        className={`w-full inline-flex items-center justify-center gap-2 rounded-md px-4 py-2.5 font-medium transition disabled:opacity-70 ${btn}`}
      >
        {busy ? (
          <>
            <Spinner />
            Skapar nyckel…
          </>
        ) : (
          "Skapa nyckel"
        )}
      </button>
      {error}
      <p className="text-xs text-muted text-center">Nyckeln visas direkt och en bekräftelse skickas till adressen.</p>
    </form>
  );
}

const inputCls =
  "w-full rounded-md border border-line bg-bg px-3 py-2.5 text-ink placeholder:text-muted focus:outline-none focus:border-accent";

function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}
