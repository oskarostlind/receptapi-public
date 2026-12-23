"use client";

import { useState, type FormEvent } from "react";

// Same limits as lib/projects.ts (validated again on the server).
const NAME_MAX = 80;
const WEBSITE_MAX = 200;
const DESC_MAX = 500;

const inputCls =
  "w-full rounded-md border border-line bg-bg px-3 py-2 text-ink placeholder:text-muted focus:outline-none focus:border-accent";

type Project = { projectName: string; website: string | null; description: string };
type State = { kind: "idle" | "busy" | "saved" | "error"; message?: string };

/** "Ditt projekt" on /konto: name, website and what the user is building. */
export function ProjectForm({ initial }: { initial: Project | null }) {
  const [projectName, setProjectName] = useState(initial?.projectName ?? "");
  const [website, setWebsite] = useState(initial?.website ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [state, setState] = useState<State>({ kind: "idle" });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setState({ kind: "busy" });
    try {
      const res = await fetch("/api/account/project", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ project_name: projectName, website, description }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        project?: { project_name: string; website: string | null; description: string };
      };
      if (!res.ok) {
        setState({ kind: "error", message: json.error ?? "Något gick fel. Försök igen." });
        return;
      }
      if (json.project) {
        setProjectName(json.project.project_name);
        setWebsite(json.project.website ?? "");
        setDescription(json.project.description);
      }
      setState({ kind: "saved" });
    } catch {
      setState({ kind: "error", message: "Nätverksfel. Försök igen." });
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-3">
      <label className="block">
        <span className="text-sm">Projekt- eller appnamn <span className="text-muted">(valfritt)</span></span>
        <input
          type="text"
          maxLength={NAME_MAX}
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          placeholder="Min receptapp"
          className={`mt-1 ${inputCls}`}
        />
      </label>
      <label className="block">
        <span className="text-sm">Hemsida, domän eller länk till appen <span className="text-muted">(valfritt)</span></span>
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
      <label className="block">
        <span className="text-sm">Vad bygger du? <span className="text-muted">(valfritt)</span></span>
        <textarea
          maxLength={DESC_MAX}
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="T.ex. en app för veckomenyer med inköpslista"
          className={`mt-1 resize-y ${inputCls}`}
        />
        <span className="mt-1 block text-xs text-muted">
          {[...description].length}/{DESC_MAX}
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={state.kind === "busy"}
          className="inline-flex justify-center rounded-md bg-accent text-accent-ink px-4 py-2 font-medium hover:opacity-90 disabled:opacity-60"
        >
          {state.kind === "busy" ? "Sparar…" : "Spara"}
        </button>
        {state.kind === "saved" ? <p className="text-sm text-moss">Sparat. Tack!</p> : null}
        {state.kind === "error" ? (
          <p role="alert" className="text-sm text-accent">
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
