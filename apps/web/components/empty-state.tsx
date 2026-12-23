export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="border border-dashed border-line rounded-md p-8 text-center max-w-xl mx-auto my-12">
      <p className="font-display text-xl mb-2">{title}</p>
      {children ? <div className="text-sm text-muted">{children}</div> : null}
    </div>
  );
}
