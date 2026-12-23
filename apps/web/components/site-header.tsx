import Link from "next/link";

const nav = [
  { href: "/recept", label: "Recept" },
  { href: "/ingredienser", label: "Ingredienser" },
  { href: "/docs", label: "Dokumentation" },
  { href: "/priser", label: "Priser" },
  { href: "/konto", label: "Konto" },
];

export function SiteHeader() {
  return (
    <header className="border-b border-line bg-bg/90 backdrop-blur sticky top-0 z-20">
      <div className="mx-auto max-w-6xl px-4 h-14 flex items-center justify-between gap-6">
        <Link href="/" className="font-display text-xl leading-none flex items-center gap-2">
          <img src="/logo.svg" alt="" width={28} height={28} className="rounded-[7px]" />
          <span>Recept</span>
          <span className="text-accent">API</span>
        </Link>
        <nav aria-label="Huvudmeny" className="flex items-center gap-4 sm:gap-6 text-sm overflow-x-auto">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="whitespace-nowrap text-muted hover:text-ink transition-colors">
              {n.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
