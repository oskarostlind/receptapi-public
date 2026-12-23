/** Static syntax-tinted code block (no runtime highlighter). */
export function CodeBlock({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <figure className="rounded-md overflow-hidden border border-line">
      {label ? (
        <figcaption className="bg-surface-2 text-xs text-muted px-4 py-1.5 font-mono border-b border-line">{label}</figcaption>
      ) : null}
      <pre className="bg-code-bg text-code-ink p-4 sm:p-5 overflow-x-auto text-[13px] leading-relaxed font-mono">
        <code>{children}</code>
      </pre>
    </figure>
  );
}
