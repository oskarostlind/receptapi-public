import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/site";
import { getContent, text } from "@/lib/sitecms";

export async function SiteFooter() {
  const cms = await getContent();
  return (
    <footer className="border-t border-line mt-20">
      <div className="mx-auto max-w-6xl px-4 py-10 grid gap-8 sm:grid-cols-3 text-sm text-muted">
        <div className="max-w-xs">
          <p className="font-display text-ink text-lg mb-2">ReceptAPI</p>
          <p>{text(cms, "allmant", "footer.about")}</p>
        </div>
        <ul className="space-y-2">
          <li><Link href="/recept" className="hover:text-ink">Alla recept</Link></li>
          <li><Link href="/ingredienser" className="hover:text-ink">Ingredienser</Link></li>
          <li><Link href="/docs" className="hover:text-ink">API-dokumentation</Link></li>
          <li><Link href="/priser" className="hover:text-ink">Priser</Link></li>
          <li><Link href="/recept-api" className="hover:text-ink">Jämför recept-API:er</Link></li>
          <li><Link href="/nyheter" className="hover:text-ink">Nyheter</Link></li>
        </ul>
        <ul className="space-y-2">
          <li><a href="/openapi.json" className="hover:text-ink">openapi.json</a></li>
          <li><a href="/llms.txt" className="hover:text-ink">llms.txt</a></li>
          <li><a href="/sitemap.xml" className="hover:text-ink">sitemap.xml</a></li>
          <li><Link href="/villkor" className="hover:text-ink">Användarvillkor</Link></li>
          <li><Link href="/integritet" className="hover:text-ink">Integritetspolicy</Link></li>
          <li><a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-ink">{CONTACT_EMAIL}</a></li>
          <li><a href="https://avyracards.se/u/receptapi" className="hover:text-ink">Digitalt visitkort</a></li>
        </ul>
      </div>
      <div className="mx-auto max-w-6xl px-4 pb-8 text-xs text-muted">
        © {new Date().getFullYear()} ReceptAPI. {text(cms, "allmant", "footer.legal")}
      </div>
    </footer>
  );
}
