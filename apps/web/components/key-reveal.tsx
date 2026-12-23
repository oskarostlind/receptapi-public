"use client";

import { useState } from "react";

/** Shows a plaintext API key once, big and monospace, with a copy button. */
export function KeyReveal({ apiKey }: { apiKey: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(apiKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mt-6">
      <div className="rounded-md border border-accent bg-code-bg text-code-ink p-4 sm:p-5 font-mono text-base sm:text-lg break-all select-all">
        {apiKey}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={copy}
          className="inline-flex rounded-md bg-accent text-accent-ink px-4 py-2 font-medium hover:opacity-90"
        >
          {copied ? "Kopierad!" : "Kopiera nyckeln"}
        </button>
        <p className="text-sm font-medium text-accent">Nyckeln visas bara en gång. Spara den nu.</p>
      </div>
    </div>
  );
}
