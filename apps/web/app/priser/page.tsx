import type { Metadata } from "next";
import Link from "next/link";
import { PlanCta } from "@/components/plan-cta";
import { CONTACT_EMAIL, pageSeo } from "@/lib/site";
import { getContent, seoOverride, text } from "@/lib/sitecms";

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const seo = seoOverride(await getContent(), "priser");
  return {
    title: seo.title ? { absolute: seo.title } : "Priser",
    description: seo.description ?? "Free, Indie, Pro och Business – ReceptAPI:s nivåer för svenska receptdata. Priser exkl. moms.",
    ...pageSeo("/priser", { title: seo.title, description: seo.description, images: seo.ogImage ? [{ url: seo.ogImage }] : undefined }),
  };
}

const tiers: {
  name: string;
  plan: "free" | "indie" | "pro" | "business";
  price: string;
  period: string;
  calls: string;
  for: string;
  rows: string[];
  cta: string;
  subject: string;
  featured?: boolean;
}[] = [
  {
    name: "Free",
    plan: "free",
    price: "0 kr",
    period: "",
    calls: "100 anrop/dag",
    for: "Hobbyprojekt, prototyper, agenter",
    rows: ["Alla endpoints", "Attribution krävs", "Community-support"],
    cta: "Hämta gratisnyckel",
    subject: "ReceptAPI – gratisnyckel",
  },
  {
    name: "Indie",
    plan: "indie",
    price: "490 kr",
    period: "/mån",
    calls: "10 000 anrop/dag",
    for: "Små appar och sajter",
    rows: ["Alla endpoints", "Ingen attribution", "E-postsupport"],
    cta: "Köp Indie",
    subject: "ReceptAPI – Indie",
  },
  {
    name: "Pro",
    plan: "pro",
    price: "2 900 kr",
    period: "/mån",
    calls: "100 000 anrop/dag",
    for: "Produkter i drift",
    rows: ["Alla endpoints", "Ingen attribution", "SLA 99,9 %", "Prioriterad support"],
    cta: "Köp Pro",
    subject: "ReceptAPI – Pro",
    featured: true,
  },
  {
    name: "Business",
    plan: "business",
    price: "9 900 kr",
    period: "/mån",
    calls: "Egen gräns",
    for: "Handel, matkassar, white-label",
    rows: ["White-label", "Egna fält och kategorier", "SLA och avtal", "Dedikerad kontakt"],
    cta: "Köp Business",
    subject: "ReceptAPI – Business",
  },
];

export default async function PricingPage() {
  const cms = await getContent();
  const c = (key: string) => text(cms, "priser", key);
  const mail = (subject: string) => `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}`;
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
      <h1 className="text-4xl sm:text-5xl">{c("title")}</h1>
      <p className="mt-4 text-muted max-w-prose">
        {c("intro")}
      </p>
      <p className="mt-2 text-sm text-muted">
        Redan kund? <Link href="/konto" className="text-accent underline underline-offset-4">Logga in på ditt konto</Link> för att
        byta plan, se förbrukning eller skapa en ny nyckel.
      </p>

      <ul className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {tiers.map((t) => (
          <li
            key={t.name}
            className={`rounded-md border p-6 flex flex-col bg-surface ${t.featured ? "border-accent" : "border-line"}`}
          >
            <h2 className="text-2xl">{t.name}</h2>
            <p className="mt-3">
              <span className="text-3xl font-display">{t.price}</span>
              <span className="text-muted">{t.period}</span>
            </p>
            <p className="mt-1 font-medium">{t.calls}</p>
            <p className="text-sm text-muted">{text(cms, "priser", `tier.${t.plan}.for`)}</p>
            <ul className="mt-5 space-y-1.5 text-sm flex-1">
              {t.rows.map((r) => (
                <li key={r} className="flex gap-2">
                  <span className="text-moss" aria-hidden>✓</span>
                  {r}
                </li>
              ))}
            </ul>
            <PlanCta plan={t.plan} label={t.cta} featured={t.featured} contactEmail={CONTACT_EMAIL} contactSubject={t.subject} />
          </li>
        ))}
      </ul>

      <section className="mt-12 grid gap-8 md:grid-cols-2">
        <div className="rounded-md border border-line p-6 bg-surface">
          <h2 className="text-2xl">{c("license.title")}</h2>
          <p className="mt-3 text-muted">
            {c("license.body")}
          </p>
          <a href={mail("ReceptAPI – datalicens")} className="mt-5 inline-flex rounded-md border border-line px-4 py-2 font-medium hover:bg-surface-2">
            {c("license.cta")}
          </a>
        </div>
        <div className="rounded-md border border-line p-6 bg-surface">
          <h2 className="text-2xl">{c("nokey.title")}</h2>
          <p className="mt-3 text-muted">
            {c("nokey.body")}
          </p>
        </div>
      </section>

      <p className="mt-10 text-sm text-muted">
        {c("footnote")}{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="text-accent underline underline-offset-4">{CONTACT_EMAIL}</a>.
      </p>
      <p className="mt-3 text-sm text-muted">
        När du skaffar en nyckel eller köper ett abonnemang godkänner du{" "}
        <Link href="/villkor" className="text-accent underline underline-offset-4">användarvillkoren</Link>, bland annat
        reglerna för <Link href="/villkor#lagring" className="text-accent underline underline-offset-4">cachning och lagring</Link>.
        Så hanterar vi personuppgifter: <Link href="/integritet" className="text-accent underline underline-offset-4">integritetspolicy</Link>.
      </p>
    </div>
  );
}
