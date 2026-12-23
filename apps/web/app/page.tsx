import Link from "next/link";
import { CodeBlock } from "@/components/code-block";
import { JsonLd } from "@/components/json-ld";
import { listRecipes, recipeCount } from "@/lib/cached-queries";
import { CONTACT_EMAIL, SITE_DESCRIPTION, SITE_URL, pageSeo } from "@/lib/site";
import { getContent, richtext, seoOverride, text } from "@/lib/sitecms";
import type { Metadata } from "next";

export async function generateMetadata(): Promise<Metadata> {
  const seo = seoOverride(await getContent(), "home");
  return {
    ...(seo.title ? { title: { absolute: seo.title } } : {}),
    ...(seo.description ? { description: seo.description } : {}),
    ...pageSeo("/", { title: seo.title, description: seo.description, images: seo.ogImage ? [{ url: seo.ogImage }] : undefined }),
  };
}

// Data comes from the tagged data cache (lib/cached-queries.ts) and is invalidated
// by tag when it changes; this is only a safety net for the page itself.
export const revalidate = 86400;

export default async function HomePage() {
  const [count, { items: sample }, cms] = await Promise.all([
    recipeCount(),
    listRecipes({ limit: 6 }),
    getContent(),
  ]);
  const shown = count > 0 ? count.toLocaleString("sv-SE") : "1 000+";
  const vars = { antal: shown };
  const t = (key: string) => text(cms, "home", key, vars);
  const rich = (key: string) => richtext(cms, "home", key, vars);

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "ReceptAPI",
      alternateName: ["Recept API", "receptapi.se"],
      url: `${SITE_URL}/`,
      inLanguage: "sv",
    },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "ReceptAPI",
      url: SITE_URL,
      logo: `${SITE_URL}/logo-180.png`,
      email: CONTACT_EMAIL,
      description: SITE_DESCRIPTION,
    },
    {
      "@context": "https://schema.org",
      "@type": "WebAPI",
      name: "ReceptAPI v1",
      url: `${SITE_URL}/docs`,
      documentation: `${SITE_URL}/openapi.json`,
      provider: { "@type": "Organization", name: "ReceptAPI", url: SITE_URL },
      termsOfService: `${SITE_URL}/villkor`,
      description: "Läs-API med svenska recept, ingredienser, allergener och steg i JSON.",
    },
    {
      "@context": "https://schema.org",
      "@type": "Dataset",
      name: "ReceptAPI – svenska recept",
      description:
        "Strukturerad datamängd med svenska recept: ingredienser, mängder, enheter, allergener (EU 14), steg, tider och portioner.",
      url: `${SITE_URL}/recept`,
      license: `${SITE_URL}/villkor#licens`,
      inLanguage: "sv",
      creator: { "@type": "Organization", name: "ReceptAPI", url: SITE_URL },
      distribution: [
        { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: `${SITE_URL}/api/v1/recipes` },
      ],
      isAccessibleForFree: true,
    },
  ];

  return (
    <>
      <JsonLd data={jsonLd} />

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-4 pt-14 pb-10 sm:pt-20 grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl leading-[1.05]">
            {t("hero.title")}
          </h1>
          <p className="mt-6 text-lg text-muted max-w-prose">
            {t("hero.body")}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/docs"
              className="inline-flex items-center rounded-md bg-accent text-accent-ink px-5 py-2.5 font-medium hover:opacity-90"
            >
              {t("hero.cta_primary")}
            </Link>
            <Link
              href="/priser"
              className="inline-flex items-center rounded-md border border-line px-5 py-2.5 font-medium hover:bg-surface-2"
            >
              {t("hero.cta_secondary")}
            </Link>
          </div>
          <p className="mt-4 text-sm text-muted">
            {t("hero.note")}
          </p>
        </div>

        <CodeBlock label={`GET ${SITE_URL}/api/v1/recipes/kladdkaka-i-mikro`}>
          {`{\n  `}<span className="code-key">&quot;data&quot;</span>{`: {\n    `}
          <span className="code-key">&quot;title&quot;</span>{`: `}<span className="code-str">&quot;Kladdkaka i mikro&quot;</span>{`,\n    `}
          <span className="code-key">&quot;servings&quot;</span>{`: `}<span className="code-num">4</span>{`,\n    `}
          <span className="code-key">&quot;total_minutes&quot;</span>{`: `}<span className="code-num">15</span>{`,\n    `}
          <span className="code-key">&quot;allergens&quot;</span>{`: [`}<span className="code-str">&quot;agg&quot;</span>{`, `}<span className="code-str">&quot;gluten&quot;</span>{`, `}<span className="code-str">&quot;mjolk&quot;</span>{`],\n    `}
          <span className="code-key">&quot;ingredients&quot;</span>{`: [\n      { `}
          <span className="code-key">&quot;raw_text&quot;</span>{`: `}<span className="code-str">&quot;3 dl strösocker&quot;</span>{`,\n        `}
          <span className="code-key">&quot;amount&quot;</span>{`: `}<span className="code-num">3</span>{`, `}
          <span className="code-key">&quot;unit&quot;</span>{`: `}<span className="code-str">&quot;dl&quot;</span>{`,\n        `}
          <span className="code-key">&quot;ingredient&quot;</span>{`: { `}<span className="code-key">&quot;slug&quot;</span>{`: `}<span className="code-str">&quot;strosocker&quot;</span>{`, `}
          <span className="code-key">&quot;category&quot;</span>{`: `}<span className="code-str">&quot;skafferi&quot;</span>{` } },\n      …\n    ],\n    `}
          <span className="code-key">&quot;steps&quot;</span>{`: [ …, { `}<span className="code-key">&quot;text&quot;</span>{`: `}<span className="code-str">&quot;Mikra på full effekt i 5 minuter.&quot;</span>{`, `}
          <span className="code-key">&quot;timer_seconds&quot;</span>{`: `}<span className="code-num">300</span>{` } ],\n    `}
          <span className="code-key">&quot;source&quot;</span>{`: { `}<span className="code-key">&quot;name&quot;</span>{`: `}<span className="code-str">&quot;Tasteline&quot;</span>{`, `}<span className="code-key">&quot;url&quot;</span>{`: `}<span className="code-str">&quot;https://…&quot;</span>{` }\n  },\n  `}
          <span className="code-key">&quot;meta&quot;</span>{`: { `}<span className="code-key">&quot;attribution&quot;</span>{`: `}<span className="code-str">&quot;Data från ReceptAPI – receptapi.se&quot;</span>{` }\n}`}
        </CodeBlock>
      </section>

      {/* What you get */}
      <section className="mx-auto max-w-6xl px-4 py-12 border-t border-line">
        <h2 className="text-2xl sm:text-3xl mb-8">{t("features.title")}</h2>
        <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n}>
              <dt className="font-medium">{t(`features.${n}.title`)}</dt>
              <dd className="mt-2 text-sm text-muted">{t(`features.${n}.body`)}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Curl */}
      <section className="mx-auto max-w-6xl px-4 py-12 border-t border-line grid gap-8 lg:grid-cols-[1fr_1.2fr] lg:items-start">
        <div>
          <h2 className="text-2xl sm:text-3xl">{t("curl.title")}</h2>
          <div className="cms-text mt-4 text-muted max-w-prose" dangerouslySetInnerHTML={{ __html: rich("curl.body") }} />
          <p className="mt-4 text-sm">
            <Link href="/docs" className="text-accent underline underline-offset-4">{t("curl.link")}</Link>
          </p>
        </div>
        <CodeBlock label="curl">
          {`curl -s "${SITE_URL}/api/v1/recipes?q=kyckling&limit=3"\n\ncurl -s -H "x-api-key: rapi_…" \\\n  "${SITE_URL}/api/v1/recipes?ingredient=blandfars&category=huvudratt"\n\ncurl -s "${SITE_URL}/api/v1/ingredients?q=grädde"`}
        </CodeBlock>
      </section>

      {/* Sample recipes */}
      {sample.length > 0 ? (
        <section className="mx-auto max-w-6xl px-4 py-12 border-t border-line">
          <div className="flex items-baseline justify-between gap-4 mb-6">
            <h2 className="text-2xl sm:text-3xl">{t("sample.title")}</h2>
            <Link href="/recept" className="text-sm text-accent underline underline-offset-4">{t("sample.link")}</Link>
          </div>
          <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
            {sample.map((r) => (
              <li key={r.slug} className="border-t border-line py-3">
                <Link href={`/recept/${r.slug}`} className="font-display text-lg hover:text-accent">{r.title}</Link>
                <p className="text-xs text-muted mt-1">{r.totalMinutes} min · {r.servings} portioner</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Trust */}
      <section className="mx-auto max-w-6xl px-4 py-12 border-t border-line">
        <div className="max-w-3xl">
          <h2 className="text-2xl sm:text-3xl">{t("trust.title")}</h2>
          <div className="cms-text mt-4 space-y-4 text-muted" dangerouslySetInnerHTML={{ __html: rich("trust.body") }} />
        </div>
      </section>
    </>
  );
}
