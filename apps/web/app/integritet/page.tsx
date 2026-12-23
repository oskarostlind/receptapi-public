import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL, LEGAL_NAME, ORG_NR, TERMS_UPDATED_LABEL, pageSeo } from "@/lib/site";

export const metadata: Metadata = {
  title: "Integritetspolicy",
  description: "Vilka personuppgifter ReceptAPI behandlar, varför, hur länge de sparas, vilka leverantörer vi använder och vilka rättigheter du har.",
  ...pageSeo("/integritet", { type: "article" }),
};

const rows: [string, string, string, string][] = [
  [
    "Konto",
    "E-postadress, lösenord (bara som scrypt-hash), när kontot skapades och senast användes",
    "Ge dig ett konto, logga in dig och skicka inloggnings- och kontomejl",
    "Avtal",
  ],
  [
    "API-nycklar och användning",
    "Nyckelns prefix (själva nyckeln sparas bara som hash), nivå, status och antal anrop per dag. Per nyckel dessutom en anropslogg (vilken endpoint, tidpunkt, statuskod, vilka recept som hämtats och sidparametrar) och en lista över vilka recept nyckeln har hämtat",
    "Leverera API:t, upprätthålla gränserna för din nivå, visa förbrukning på /konto, upptäcka och utreda massnedladdning och otillåten vidarespridning",
    "Avtal och berättigat intresse",
  ],
  [
    "Projektinformation",
    "Projektnamn, hemsida och din beskrivning av vad du bygger, kopplat till din e-postadress",
    "Förstå vad nycklarna används till, ge support och bedöma missbruk",
    "Berättigat intresse",
  ],
  [
    "Betalning",
    "Namn, faktureringsadress, momsnummer, e-post och betalningshistorik. Kortuppgifter hanteras bara av Stripe – vi ser dem aldrig",
    "Ta betalt, fakturera och hantera abonnemanget",
    "Avtal och rättslig förpliktelse (bokföring)",
  ],
  [
    "Anrop utan nyckel",
    "Nätverk (IPv4 /24 eller IPv6 /48, aldrig hela IP-adressen), land, webbläsarens user agent och antal anrop per dag",
    "Upprätthålla gratisgränserna och skydda tjänsten mot skrapning och missbruk",
    "Berättigat intresse",
  ],
  [
    "Webbplatsbesök",
    "Aggregerad besöksstatistik via Vercel Web Analytics (inga cookies, ingen spårning mellan sajter) och tekniska loggar med IP-adress hos vår driftleverantör",
    "Drift, felsökning, säkerhet och förstå hur sajten används",
    "Berättigat intresse",
  ],
  [
    "Kontakt",
    "Det du skriver till oss och din e-postadress",
    "Svara på frågor, supportärenden och begäran om borttagning",
    "Berättigat intresse eller avtal",
  ],
];

const processors: [string, string, string][] = [
  ["Vercel", "Drift av webbplats och API, brandvägg, loggar, besöksstatistik", "Servrar i Stockholm (arn1); bolaget i USA"],
  ["Neon", "Databas", "Frankfurt, EU"],
  ["Stripe", "Betalning och fakturor", "Irland/USA"],
  ["Resend", "Utskick av mejl", "Irland (eu-west-1); bolaget i USA"],
];

export default function IntegritetPage() {
  const controller = ORG_NR ? `${LEGAL_NAME} (org.nr ${ORG_NR})` : LEGAL_NAME;
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <article className="prose-sv min-w-0">
        <p className="text-sm text-muted mb-2">Gäller från {TERMS_UPDATED_LABEL}</p>
        <h1 className="text-4xl sm:text-5xl mb-6">Integritetspolicy</h1>
        <p>
          Här beskriver vi vilka personuppgifter ReceptAPI behandlar och varför. Personuppgiftsansvarig är {controller}.
          Kontakt: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
        <p>
          API:t innehåller recept, inte personuppgifter. Vi tar inte emot några uppgifter om dina slutanvändare, och
          vi säljer aldrig personuppgifter.
        </p>

        <h2 id="uppgifter">Vilka uppgifter, varför och med vilken rättslig grund</h2>
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr><th>Vad</th><th>Uppgifter</th><th>Ändamål</th><th>Rättslig grund</th></tr>
            </thead>
            <tbody>
              {rows.map(([what, data, purpose, basis]) => (
                <tr key={what}><td>{what}</td><td>{data}</td><td>{purpose}</td><td>{basis}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          &quot;Berättigat intresse&quot; betyder att vi har vägt vårt intresse av att driva och skydda tjänsten mot din
          integritet. Vi sparar så lite som möjligt, till exempel bara nätverket i stället för hela IP-adressen.
        </p>

        <h2 id="lagring">Hur länge vi sparar uppgifterna</h2>
        <ul>
          <li>Konto, nycklar och användning per nyckel: så länge du har ett konto. Ber du oss radera kontot raderar vi det inom 30 dagar.</li>
          <li>Anropsloggen per nyckel (endpoint, tidpunkt, vilka recept): 90 dagar. Listan över vilka recept en nyckel har hämtat sparas så länge nyckeln finns.</li>
          <li>Projektinformation: så länge du har ett konto eller en nyckel. Du ändrar den själv under &quot;Ditt projekt&quot; på <Link href="/konto">/konto</Link>.</li>
          <li>Bokföringsunderlag (fakturor och betalningar): 7 år enligt bokföringslagen.</li>
          <li>Anrop utan nyckel: högst 13 månader.</li>
          <li>Inloggningslänkar: slutar gälla efter 60 minuter (länkar i välkomstmejl efter 7 dagar).</li>
          <li>Mejl till oss: så länge ärendet pågår och högst 24 månader därefter.</li>
        </ul>

        <h2 id="cookies">Cookies</h2>
        <p>
          Vi använder bara en nödvändig cookie, <code>rapi_session</code>, som håller dig inloggad på{" "}
          <Link href="/konto">/konto</Link> i högst 30 dagar. Den sätts bara när du loggar in. Besöksstatistiken använder
          inga cookies. Vid misstänkt bottrafik kan vår driftleverantörs brandvägg sätta en tillfällig säkerhetscookie
          efter en kontroll i webbläsaren.
        </p>

        <h2 id="leverantorer">Leverantörer (personuppgiftsbiträden)</h2>
        <p>Vi använder de här leverantörerna, som bara får behandla uppgifterna för vår räkning:</p>
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr><th>Leverantör</th><th>Uppgift</th><th>Plats</th></tr>
            </thead>
            <tbody>
              {processors.map(([name, task, place]) => (
                <tr key={name}><td>{name}</td><td>{task}</td><td>{place}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          När uppgifter kan föras till USA sker det med stöd av EU:s beslut om adekvat skyddsnivå (EU–US Data Privacy
          Framework) eller EU-kommissionens standardavtalsklausuler.
        </p>

        <h2 id="rattigheter">Dina rättigheter</h2>
        <p>Enligt dataskyddsförordningen (GDPR) har du rätt att:</p>
        <ul>
          <li>få veta vilka uppgifter vi har om dig och få en kopia,</li>
          <li>få felaktiga uppgifter rättade,</li>
          <li>få uppgifter raderade, om vi inte måste spara dem enligt lag,</li>
          <li>invända mot behandling som bygger på berättigat intresse,</li>
          <li>begära att behandlingen begränsas,</li>
          <li>få ut uppgifter du gett oss i ett maskinläsbart format (dataportabilitet).</li>
        </ul>
        <p>
          Mejla <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> så svarar vi inom en månad. Tycker du att vi
          behandlar dina uppgifter fel kan du klaga hos Integritetsskyddsmyndigheten (
          <a href="https://www.imy.se" rel="noopener">imy.se</a>).
        </p>

        <h2 id="andringar">Ändringar</h2>
        <p>
          Ändrar vi policyn uppdaterar vi datumet överst. Väsentliga ändringar meddelar vi via e-post till dig som har
          ett konto. Se även <Link href="/villkor">användarvillkoren</Link>.
        </p>
      </article>
    </div>
  );
}
