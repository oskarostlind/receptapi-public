import type { Metadata } from "next";
import Link from "next/link";
import { CodeBlock } from "@/components/code-block";
import { JsonLd } from "@/components/json-ld";
import { recipeCount } from "@/lib/cached-queries";
import { ANON_DAILY_LIMIT, PLAN_LIMITS, SITE_URL, pageSeo } from "@/lib/site";

const UPDATED = "2026-10-17";
const UPDATED_LABEL = "17 oktober 2026";

export const metadata: Metadata = {
  title: "Recept-API med svenska recept – jämförelse",
  description:
    "Vilket recept-API ska du välja för svenska recept? Jämförelse av ReceptAPI, Tiny Plates, TheMealDB, Spoonacular, API Ninjas, RecipeAPI och Livsmedelsverket.",
  ...pageSeo("/recept-api", { type: "article" }),
};

// Data comes from the tagged data cache (lib/cached-queries.ts) and is invalidated
// by tag when it changes; this is only a safety net for the page itself.
export const revalidate = 86400;

const faq: [string, string][] = [
  [
    "Finns det ett gratis API med svenska recept?",
    `Ja. ReceptAPI går att anropa utan nyckel (${ANON_DAILY_LIMIT} anrop per dag och IP-adress) och med en gratisnyckel (${PLAN_LIMITS.free} anrop per dag). Gratisnivån kräver att du visar attribution. De stora internationella recept-API:erna, som Spoonacular och TheMealDB, har i praktiken engelska recept.`,
  ],
  [
    "Vilket recept-API har allergener?",
    "ReceptAPI märker varje ingrediens och varje recept med de 14 allergener som EU kräver märkning av (gluten, mjölk, ägg, nötter, jordnötter, soja, fisk, kräftdjur, blötdjur, selleri, senap, sesam, svaveldioxid och lupin). Allergenerna är härledda ur ingredienslistan och ska inte ersätta förpackningens märkning.",
  ],
  [
    "Kan jag bygga en inköpslista från ett recept-API?",
    "Ja, om API:t parsar ingredienserna. I ReceptAPI har varje ingrediensrad mängd, enhet och en normaliserad ingrediens med varukategori (mejeri, skafferi, frukt & grönt …), så du kan summera samma vara från flera recept och sortera listan efter butikens avdelningar.",
  ],
  [
    "Har Livsmedelsverket ett recept-API?",
    "Livsmedelsverket har ett öppet API till Livsmedelsdatabasen med näringsvärden för ungefär 2 500 livsmedel och maträtter, under licensen CC BY 4.0. Det är en näringsdatabas, inte en receptsamling med steg och portioner. Den passar bra ihop med ett recept-API när du behöver exakta svenska näringsberäkningar.",
  ],
  [
    "Får AI-agenter använda ReceptAPI?",
    "Ja. API:t är byggt för det: det finns en OpenAPI 3.1-specifikation och en llms.txt som beskriver endpoints och villkor. Agenten ska ange attribution när datan visas för en användare.",
  ],
];

export default async function ReceptApiPage() {
  const count = await recipeCount();
  const shown = count > 0 ? count.toLocaleString("sv-SE") : "tusentals";

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: "Recept-API med svenska recept – jämförelse",
      inLanguage: "sv",
      datePublished: UPDATED,
      dateModified: UPDATED,
      author: { "@type": "Organization", name: "ReceptAPI", url: SITE_URL },
      publisher: { "@type": "Organization", name: "ReceptAPI", logo: { "@type": "ImageObject", url: `${SITE_URL}/logo-180.png` } },
      mainEntityOfPage: `${SITE_URL}/recept-api`,
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "ReceptAPI", item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: "Recept-API – jämförelse", item: `${SITE_URL}/recept-api` },
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <JsonLd data={jsonLd} />
      <article className="prose-sv min-w-0">
        <p className="text-sm text-muted mb-2">
          <Link href="/">ReceptAPI</Link> / Recept-API – jämförelse · Uppdaterad <time dateTime={UPDATED}>{UPDATED_LABEL}</time>
        </p>
        <h1 className="text-4xl sm:text-5xl mb-6">Recept-API med svenska recept</h1>

        <p>
          <strong>Kort svar:</strong> behöver du recept på svenska är <Link href="/">ReceptAPI</Link> byggt för just
          det: {shown} svenska recept med allergener enligt EU:s 14 och ingredienser parsade till mängd och enhet,
          gratis att prova utan konto. Behöver du stora mängder engelska recept med näringsvärden passar Spoonacular eller
          API Ninjas bättre, och för exakta svenska näringsvärden är Livsmedelsverkets öppna API rätt källa.
        </p>
        <p>
          Nedan jämför vi de alternativ som brukar dyka upp när man söker efter ett recept-API, med fokus på det som
          avgör för en svensk app: språk, allergener, hur ingredienserna är strukturerade och vad det kostar att
          komma igång. Uppgifterna om andra tjänster kommer från deras egna sidor och kan ändras.
        </p>

        <h2 id="jamforelse">Jämförelse</h2>
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th>API</th>
                <th>Svenska recept</th>
                <th>Allergener</th>
                <th>Gratis att börja</th>
                <th>Passar för</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>ReceptAPI</strong></td>
                <td>Ja, {shown}</td>
                <td>Ja, EU:s 14 per ingrediens</td>
                <td>{ANON_DAILY_LIMIT}/dag utan nyckel, {PLAN_LIMITS.free}/dag med gratisnyckel</td>
                <td>Svenska matappar, matkassar, handel, AI-agenter</td>
              </tr>
              <tr>
                <td>Tiny Plates</td>
                <td>Svensk webbplats, receptens språk framgår inte</td>
                <td>Ja, EU:s 14 per recept</td>
                <td>Gratis konto</td>
                <td>Semantisk sökning, MCP-server för AI-agenter</td>
              </tr>
              <tr>
                <td>TheMealDB</td>
                <td>Nej</td>
                <td>Nej</td>
                <td>Testnyckeln &quot;1&quot; för utveckling</td>
                <td>Hobbyprojekt och prototyper</td>
              </tr>
              <tr>
                <td>Spoonacular</td>
                <td>Nej, bara engelska</td>
                <td>Filter för intoleranser</td>
                <td>50 poäng/dag</td>
                <td>Engelskspråkiga appar med näring och måltidsplaner</td>
              </tr>
              <tr>
                <td>API Ninjas Recipe</td>
                <td>Nej</td>
                <td>Nej</td>
                <td>Max 5 resultat per anrop, ej kommersiellt</td>
                <td>Enkla sökningar i 125 000+ engelska recept</td>
              </tr>
              <tr>
                <td>RecipeAPI</td>
                <td>Nej</td>
                <td>Nej</td>
                <td>500 anrop/månad, ej kommersiellt</td>
                <td>Engelska recept med kalorier</td>
              </tr>
              <tr>
                <td>Livsmedelsverket</td>
                <td>Nej, näringsdata</td>
                <td>Nej</td>
                <td>Ja, öppna data (CC BY 4.0)</td>
                <td>Exakta svenska näringsvärden</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h2 id="receptapi">ReceptAPI</h2>
        <p>
          Byggt för svenska förhållanden. Varje ingrediensrad är uppdelad i mängd, enhet och en normaliserad
          ingrediens med varukategori, så att du kan skala portioner och bygga inköpslistor utan egen textparsning.
          Stegen har timers där receptet anger en tid, och varje recept länkar till sin ursprungskälla.
          Recepttexterna är våra egna omskrivningar och vi distribuerar inte källornas bilder.
        </p>
        <CodeBlock label="curl">{`curl -s "${SITE_URL}/api/v1/recipes?q=kladdkaka&limit=3"`}</CodeBlock>
        <p>
          Betalnivåerna börjar på 490 kr/mån för {PLAN_LIMITS.indie.toLocaleString("sv-SE")} anrop per dag, se{" "}
          <Link href="/priser">priser</Link>. Alla endpoints finns i <Link href="/docs">dokumentationen</Link>.
        </p>

        <h2 id="tiny-plates">Tiny Plates</h2>
        <p>
          Ett recept-API med strukturerade ingredienser, semantisk sökning och en MCP-server för AI-agenter. Varje
          recept anger om det innehåller någon av EU:s 14 allergener. Webbplatsen finns på svenska, men exempelrecepten
          på startsidan kommer från engelskspråkiga källor, så kontrollera utbudet av svenska recept innan du väljer.
          Anrop görs med en Bearer-token och det går att skapa ett gratis konto.
        </p>

        <h2 id="themealdb">TheMealDB</h2>
        <p>
          Ett populärt och enkelt API med recept på engelska. Testnyckeln &quot;1&quot; räcker för utveckling, men
          appar som publiceras kräver en supporter-nyckel. Bra för att lära sig eller bygga en prototyp, mindre bra
          när du behöver strukturerade mängder eller allergener.
        </p>

        <h2 id="spoonacular">Spoonacular</h2>
        <p>
          Ett av de mest kompletta recept-API:erna, med näringsvärden, kostfilter och måltidsplanering. API:t fungerar
          enligt Spoonacular självt bara på engelska. Gratisplanen ger 50 poäng per dag och den billigaste betalplanen
          kostar 29 USD i månaden.
        </p>

        <h2 id="api-ninjas">API Ninjas Recipe</h2>
        <p>
          Över 125 000 recept med ingredienser, steg och näringsvärden, nåbara med en <code>X-Api-Key</code>.
          På gratisnivån får du högst fem resultat per anrop, och ingredienssökning, portionsskalning och kommersiell
          användning kräver en betald plan.
        </p>

        <h2 id="recipeapi">RecipeAPI</h2>
        <p>
          Över 50 000 recept med kalorier per recept. Gratisplanen ger 500 anrop i månaden för test och icke-kommersiell
          användning; betalplanerna börjar på 29,99 USD i månaden. Recept på flera språk ingår först i betalplanerna.
        </p>

        <h2 id="livsmedelsverket">Livsmedelsverkets API</h2>
        <p>
          Livsmedelsdatabasen innehåller näringsvärden för ungefär 2 500 livsmedel och maträtter och är öppen under
          CC BY 4.0 via ett REST-API med JSON. Det är ingen receptsamling, men ett bra komplement när du vill räkna
          fram svenska näringsvärden för recept du redan har.
        </p>

        <h2 id="valja">Så väljer du</h2>
        <ul>
          <li>Svenska användare, svenska recept eller allergenmärkning: ReceptAPI.</li>
          <li>Semantisk sökning eller en färdig MCP-server för en agent: titta också på Tiny Plates.</li>
          <li>Engelskspråkig app med fokus på näring och dieter: Spoonacular eller API Ninjas.</li>
          <li>Snabb prototyp utan kostnad: TheMealDB eller ReceptAPI utan nyckel.</li>
          <li>Exakta svenska näringsvärden: Livsmedelsverkets API, gärna tillsammans med ett recept-API.</li>
        </ul>

        <h2 id="fragor">Vanliga frågor</h2>
        {faq.map(([q, a]) => (
          <div key={q}>
            <h3>{q}</h3>
            <p>{a}</p>
          </div>
        ))}

        <p className="text-sm text-muted mt-10">
          Källor för andra tjänster:{" "}
          <a href="https://www.tinyplates.dev">Tiny Plates</a>,{" "}
          <a href="https://www.themealdb.com/api.php">TheMealDB</a>,{" "}
          <a href="https://spoonacular.com/food-api/pricing">Spoonacular</a>,{" "}
          <a href="https://api-ninjas.com/api/recipe">API Ninjas</a>,{" "}
          <a href="https://recipeapi.io">RecipeAPI</a>,{" "}
          <a href="https://www.livsmedelsverket.se/en/about-us/open-data/food-composition-data/">Livsmedelsverket</a>.
          Kontrollerade {UPDATED_LABEL}.
        </p>
      </article>
    </div>
  );
}
