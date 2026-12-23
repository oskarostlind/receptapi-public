"use client";

import { useState, type FormEvent } from "react";
import { KeyReveal } from "./key-reveal";

const inputCls =
  "w-full rounded-md border border-line bg-bg px-3 py-2 text-ink placeholder:text-muted focus:outline-none focus:border-accent";
const primaryBtn =
  "inline-flex justify-center rounded-md bg-accent text-accent-ink px-4 py-2 font-medium hover:opacity-90 disabled:opacity-60";

type FormState = { kind: "idle" | "busy" | "done" | "error"; message?: string };

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; json: { error?: string; message?: string } }> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  return { ok: res.ok, json };
}

/** E-mail + password sign-in, with a switch to "forgot / no password yet". */
export function LoginForm({ contactEmail }: { contactEmail: string }) {
  const [mode, setMode] = useState<"login" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [state, setState] = useState<FormState>({ kind: "idle" });

  async function login(e: FormEvent) {
    e.preventDefault();
    setState({ kind: "busy" });
    try {
      const { ok, json } = await postJson("/api/auth/login", { email, password });
      if (!ok) {
        setState({ kind: "error", message: json.error ?? "Något gick fel. Försök igen." });
        return;
      }
      window.location.assign("/konto");
    } catch {
      setState({ kind: "error", message: "Nätverksfel. Försök igen." });
    }
  }

  async function reset(e: FormEvent) {
    e.preventDefault();
    setState({ kind: "busy" });
    try {
      const { ok, json } = await postJson("/api/auth/reset", { email });
      if (!ok) {
        setState({ kind: "error", message: json.error ?? "Något gick fel. Försök igen." });
        return;
      }
      setState({ kind: "done", message: json.message });
    } catch {
      setState({ kind: "error", message: "Nätverksfel. Försök igen." });
    }
  }

  if (mode === "reset") {
    if (state.kind === "done") {
      return (
        <div className="mt-4">
          <p className="font-medium">Kolla din e-post</p>
          <p className="mt-1 text-muted">{state.message}</p>
          <p className="mt-3 text-sm text-muted">
            Inget mejl? Kontrollera att adressen är den du köpte eller skapade nyckeln med, eller skriv till{" "}
            <a href={`mailto:${contactEmail}`} className="text-accent underline underline-offset-4">{contactEmail}</a>.
          </p>
        </div>
      );
    }
    return (
      <form onSubmit={reset} className="mt-4 space-y-3">
        <p className="text-sm text-muted">
          Första gången, eller glömt lösenordet? Vi mejlar en länk där du väljer lösenord.
        </p>
        <label className="block">
          <span className="text-sm">E-post</span>
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`mt-1 ${inputCls}`} />
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={state.kind === "busy"} className={primaryBtn}>
            {state.kind === "busy" ? "Skickar…" : "Skicka länk"}
          </button>
          <button type="button" onClick={() => { setMode("login"); setState({ kind: "idle" }); }} className="text-sm text-muted underline underline-offset-4 hover:text-ink">
            Tillbaka till inloggning
          </button>
        </div>
        {state.kind === "error" ? <p className="text-sm text-accent">{state.message}</p> : null}
      </form>
    );
  }

  return (
    <form onSubmit={login} className="mt-4 space-y-3">
      <label className="block">
        <span className="text-sm">E-post</span>
        <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`mt-1 ${inputCls}`} />
      </label>
      <label className="block">
        <span className="text-sm">Lösenord</span>
        <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`mt-1 ${inputCls}`} />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={state.kind === "busy"} className={primaryBtn}>
          {state.kind === "busy" ? "Loggar in…" : "Logga in"}
        </button>
        <button type="button" onClick={() => { setMode("reset"); setState({ kind: "idle" }); }} className="text-sm text-muted underline underline-offset-4 hover:text-ink">
          Glömt eller inget lösenord?
        </button>
      </div>
      {state.kind === "error" ? <p className="text-sm text-accent">{state.message}</p> : null}
    </form>
  );
}

/** Choose a password from a mailed link. */
export function SetPasswordForm({ token, email }: { token: string; email: string }) {
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [state, setState] = useState<FormState>({ kind: "idle" });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== repeat) {
      setState({ kind: "error", message: "Lösenorden matchar inte." });
      return;
    }
    setState({ kind: "busy" });
    try {
      const { ok, json } = await postJson("/api/auth/password", { token, password });
      if (!ok) {
        setState({ kind: "error", message: json.error ?? "Något gick fel. Försök igen." });
        return;
      }
      window.location.assign("/konto");
    } catch {
      setState({ kind: "error", message: "Nätverksfel. Försök igen." });
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <p className="text-muted">
        Välj lösenord för <strong className="text-ink">{email}</strong>. Minst 10 tecken.
      </p>
      <label className="block">
        <span className="text-sm">Nytt lösenord</span>
        <input type="password" required minLength={10} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`mt-1 ${inputCls}`} />
      </label>
      <label className="block">
        <span className="text-sm">Upprepa lösenordet</span>
        <input type="password" required minLength={10} autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} className={`mt-1 ${inputCls}`} />
      </label>
      <button type="submit" disabled={state.kind === "busy"} className={primaryBtn}>
        {state.kind === "busy" ? "Sparar…" : "Spara och logga in"}
      </button>
      {state.kind === "error" ? <p className="text-sm text-accent">{state.message}</p> : null}
    </form>
  );
}

/** Change password while signed in. */
export function ChangePasswordForm({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [state, setState] = useState<FormState>({ kind: "idle" });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setState({ kind: "busy" });
    try {
      const { ok, json } = await postJson("/api/account/password", { current, password });
      if (!ok) {
        setState({ kind: "error", message: json.error ?? "Något gick fel. Försök igen." });
        return;
      }
      setCurrent("");
      setPassword("");
      setState({ kind: "done", message: "Lösenordet är bytt. Andra inloggade enheter har loggats ut." });
    } catch {
      setState({ kind: "error", message: "Nätverksfel. Försök igen." });
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-3 inline-flex rounded-md border border-line px-3 py-1.5 text-sm font-medium hover:bg-surface-2">
        Byt lösenord
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3 max-w-sm">
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <label className="block">
        <span className="text-sm">Nuvarande lösenord</span>
        <input type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={`mt-1 ${inputCls}`} />
      </label>
      <label className="block">
        <span className="text-sm">Nytt lösenord (minst 10 tecken)</span>
        <input type="password" required minLength={10} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`mt-1 ${inputCls}`} />
      </label>
      <button type="submit" disabled={state.kind === "busy"} className={primaryBtn}>
        {state.kind === "busy" ? "Sparar…" : "Spara nytt lösenord"}
      </button>
      {state.kind === "error" ? <p className="text-sm text-accent">{state.message}</p> : null}
      {state.kind === "done" ? <p className="text-sm text-moss">{state.message}</p> : null}
    </form>
  );
}

/** For a signed-in account without password (fresh from checkout): mail the set-password link. */
export function SendPasswordLinkButton({ email }: { email: string }) {
  const [state, setState] = useState<FormState>({ kind: "idle" });

  async function send() {
    setState({ kind: "busy" });
    try {
      const { ok, json } = await postJson("/api/auth/reset", { email });
      setState(ok ? { kind: "done", message: `Länken är skickad till ${email}.` } : { kind: "error", message: json.error ?? "Något gick fel." });
    } catch {
      setState({ kind: "error", message: "Nätverksfel. Försök igen." });
    }
  }

  return (
    <div className="mt-3">
      {state.kind === "done" ? (
        <p className="text-sm text-moss">{state.message}</p>
      ) : (
        <button type="button" onClick={send} disabled={state.kind === "busy"} className={primaryBtn}>
          {state.kind === "busy" ? "Skickar…" : "Mejla länk för att välja lösenord"}
        </button>
      )}
      {state.kind === "error" ? <p className="mt-2 text-sm text-accent">{state.message}</p> : null}
    </div>
  );
}

/** Issues a new key (replacing the old one) and shows it once. */
export function RotateKeyButton({ keyId, pending }: { keyId: number; pending: boolean }) {
  const [state, setState] = useState<{ kind: "idle" | "busy" | "done" | "error"; key?: string; message?: string }>({
    kind: "idle",
  });

  async function rotate() {
    if (
      !pending &&
      !window.confirm("Skapa en ny nyckel? Den nuvarande slutar fungera direkt, så du behöver byta den i dina appar.")
    ) {
      return;
    }
    setState({ kind: "busy" });
    try {
      const res = await fetch(`/api/account/keys/${keyId}/rotate`, { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as { data?: { key?: string }; error?: string };
      if (!res.ok || !json.data?.key) {
        setState({ kind: "error", message: json.error ?? "Något gick fel. Försök igen." });
        return;
      }
      setState({ kind: "done", key: json.data.key });
    } catch {
      setState({ kind: "error", message: "Nätverksfel. Försök igen." });
    }
  }

  if (state.kind === "done" && state.key) {
    return (
      <div className="mt-2">
        <p className="text-sm font-medium">{pending ? "Din nyckel:" : "Din nya nyckel (den gamla är nu ogiltig):"}</p>
        <KeyReveal apiKey={state.key} />
      </div>
    );
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={rotate}
        disabled={state.kind === "busy"}
        className={`inline-flex rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-60 ${
          pending ? "bg-accent text-accent-ink hover:opacity-90" : "border border-line hover:bg-surface-2"
        }`}
      >
        {state.kind === "busy" ? "Skapar…" : pending ? "Hämta nyckeln" : "Skapa ny nyckel"}
      </button>
      {state.kind === "error" ? <p className="mt-2 text-sm text-accent">{state.message}</p> : null}
    </div>
  );
}
