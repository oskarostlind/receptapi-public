import type { Metadata } from "next";
import Link from "next/link";
import { ANON_DAILY_LIMIT, ATTRIBUTION, CONTACT_EMAIL, LEGAL_NAME, ORG_NR, PLAN_LIMITS, SITE_URL, TERMS_UPDATED_LABEL, pageSeo } from "@/lib/site";

export const metadata: Metadata = {
  title: "Användarvillkor",
  description:
    "Villkor för ReceptAPI: licens, attribution, cachning och lagring av recept, borttagna recept, allergener, betalning, uppsägning och ansvar.",
  ...pageSeo("/villkor", { type: "article" }),
};

const toc: [string, string][] = [
  ["#parter", "1. Parter och tjänsten"],
  ["#konto", "2. Konto och nycklar"],
  ["#licens", "3. Licens och tillåten användning"],
  ["#attribution", "4. Attribution"],
  ["#lagring", "5. Cachning och lagring"],
  ["#innehall", "6. Innehåll och källor"],
  ["#allergener", "7. Allergener och näring"],
  ["#tillganglighet", "8. Tillgänglighet och ändringar"],
  ["#betalning", "9. Pris, betalning och uppsägning"],
  ["#avstangning", "10. Avstängning"],
  ["#ansvar", "11. Ansvar"],
  ["#personuppgifter", "12. Personuppgifter"],
  ["#andringar", "13. Ändringar av villkoren"],
  ["#tvist", "14. Tillämplig lag"],
  ["#kontakt", "15. Kontakt och borttagning"],
];

export default function VillkorPage() {
  const provider = ORG_NR ? `${LEGAL_NAME} (org.nr ${ORG_NR})` : LEGAL_NAME;
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16 lg:grid lg:grid-cols-[220px_1fr] lg:gap-12">
      <nav aria-label="Innehåll" className="mb-8 lg:mb-0 lg:sticky lg:top-20 lg:self-start text-sm">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 lg:block lg:space-y-2">
          {toc.map(([href, label]) => (
            <li key={href}>
              <a href={href} className="text-muted hover:text-ink">{label}</a>
            </li>
          ))}
        </ul>
      </nav>

      <article className="prose-sv min-w-0 max-w-3xl">
        <p className="text-sm text-muted mb-2">Gäller från {TERMS_UPDATED_LABEL}</p>
        <h1 className="text-4xl sm:text-5xl mb-6">Användarvillkor</h1>
        <p>
          De här villkoren gäller när du använder ReceptAPI, både webbplatsen {SITE_URL} och API:t under{" "}
          <code>{SITE_URL}/api/v1</code>. Genom att skaffa en nyckel, köpa ett abonnemang eller anropa API:t godkänner
          du villkoren. Använder du tjänsten för ett företag godkänner du dem för företagets räkning.
        </p>

        <h2 id="parter">1. Parter och tjänsten</h2>
        <p>
          Tjänsten tillhandahålls av {provider} (&quot;vi&quot;). Du som använder tjänsten kallas &quot;du&quot; eller
          &quot;kunden&quot;. Dina användare, alltså de som använder din app eller tjänst, kallas &quot;slutanvändare&quot;.
        </p>
        <p>
          ReceptAPI är ett läs-API med svenska recept som strukturerad data: ingredienser, mängder, steg, tider,
          kategorier, allergener och i vissa fall näringsvärden. Tjänsten riktar sig främst till företag och andra
          näringsidkare.
        </p>

        <h2 id="konto">2. Konto och nycklar</h2>
        <ul>
          <li>En nyckel är personlig för dig eller ditt företag. Du får inte dela, sälja eller publicera den.</li>
          <li>Du ansvarar för all användning av dina nycklar. Misstänker du att en nyckel läckt skapar du en ny på{" "}
            <Link href="/konto">/konto</Link>; den gamla slutar då gälla direkt.</li>
          <li>Free-nycklar delas ut en per e-postadress. Du får inte skaffa flera nycklar eller använda flera nätverk för att komma runt gränserna.</li>
          <li>Uppgifterna du lämnar (e-post, faktureringsuppgifter) ska vara korrekta.</li>
        </ul>

        <h2 id="licens">3. Licens och tillåten användning</h2>
        <p>
          Så länge du följer villkoren och har en giltig nivå får du en icke-exklusiv, icke överlåtbar rätt att hämta
          data via API:t och visa den för slutanvändare i dina egna appar, webbplatser och tjänster. Rätten gäller inom
          gränsen för din nivå (anrop per dag, se <Link href="/priser">priser</Link>) och upphör när nivån upphör.
        </p>
        <p>Du får inte:</p>
        <ul>
          <li>sälja, licensiera ut eller dela datan vidare som en datamängd, fil eller ett eget API,</li>
          <li>bygga en konkurrerande receptdatabas eller recept-API med hjälp av datan,</li>
          <li>massladda ner eller kopiera hela eller väsentliga delar av banken, varken via API:t eller genom att skrapa
            webbplatsen (det kräver en <Link href="/priser">datalicens</Link>),</li>
          <li>kringgå gränser, spärrar eller tekniska skydd,</li>
          <li>framställa datan som din egen eller ta bort källhänvisningen när du visar ett helt recept,</li>
          <li>använda tjänsten på ett sätt som strider mot lag eller skadar oss, källorna eller andra användare.</li>
        </ul>
        <p>
          AI-assistenter och agenter får använda API:t för att svara en användare, med attribution enligt punkt 4.
          Att använda datan för att träna AI-modeller kräver en datalicens.
        </p>
        <p id="markning">
          <strong>Spårbar märkning.</strong> API-svar till en nyckel kan innehålla en osynlig märkning som är unik för
          nyckeln, till exempel i taggarnas ordning och i typografin (vanligt eller hårt mellanslag, bindestreck eller
          tankstreck). Märkningen ändrar aldrig receptens innehåll: mängder, enheter, ingredienser, allergener,
          näringsvärden, tider och steg är alltid desamma. Vi använder den för att spåra otillåten vidarespridning av
          datan till den nyckel den hämtats med. Du får inte ta bort eller försöka kringgå märkningen.
        </p>

        <h2 id="attribution">4. Attribution</h2>
        <p>
          På nivåerna utan nyckel ({ANON_DAILY_LIMIT} anrop per dag) och Free ({PLAN_LIMITS.free} anrop per dag) ska
          texten <strong>{ATTRIBUTION}</strong> visas synligt där datan används, med länk till {SITE_URL} eller till
          receptets <code>url</code>. Betalda nivåer slipper den texten. På alla nivåer gäller att du inte får ta bort
          receptets källhänvisning (<code>source</code>) om du visar hela receptet.
        </p>

        <h2 id="lagring">5. Cachning och lagring</h2>
        <p>Du får lagra data från API:t enligt följande:</p>
        <ul>
          <li>
            <strong>Cache:</strong> du får cacha API-svar i upp till 30 dagar för att göra din tjänst snabbare och minska
            antalet anrop. Därefter ska datan hämtas på nytt eller raderas.
          </li>
          <li>
            <strong>Sparat av slutanvändare:</strong> recept som en slutanvändare själv har valt, till exempel i en
            veckoplan, bland favoriter, i en inköpslista eller i sin historik, får du spara så länge slutanvändaren har
            kvar dem och du har en aktiv nyckel (Free räknas).
          </li>
          <li>
            <strong>Inte tillåtet:</strong> att i förväg hämta och lagra recept som ingen slutanvändare har valt, utöver
            cache enligt ovan, eller att på annat sätt bygga upp en egen kopia av banken.
          </li>
        </ul>
        <p>
          <strong>Borttagna recept.</strong> Vi kan ta bort recept ur banken, till exempel om en källa eller
          rättighetsinnehavare begär det. Borttagna recept listas i{" "}
          <Link href="/docs#removed"><code>GET /api/v1/recipes/removed</code></Link>, och{" "}
          <code>GET /api/v1/recipes/{"{slug}"}</code> svarar då <code>410 Gone</code>. Lagrar du recept ska du hämta
          listan minst en gång i veckan och radera ditt sparade innehåll för borttagna recept inom 30 dagar från
          borttagningen. Du får behålla receptets slug och titel för att visa slutanvändaren att receptet inte längre är
          tillgängligt.
        </p>
        <p>
          <strong>När din nyckel upphör</strong> ska du radera lagrad data från ReceptAPI inom 30 dagar.
        </p>

        <h2 id="innehall">6. Innehåll och källor</h2>
        <ul>
          <li>Beskrivningar och instruktioner är ReceptAPI:s egna omskrivningar.</li>
          <li>Ingredienser, mängder, tider och portioner är faktauppgifter som hämtats från publika receptkällor. Källan anges för varje recept.</li>
          <li>Bilder från källorna ingår inte i tjänsten.</li>
          <li>Bilderna i tjänsten är AI-genererade illustrationer, inte foton av den tillagade rätten, och ges utan garanti för att de motsvarar resultatet. Alla recept har inte bild, och bilder läggs till löpande. Den som visar en bild ska ange att den är AI-genererad.</li>
          <li>Recepten är inte provlagade av oss. Vi garanterar inte att mängder, tider eller steg är korrekta eller fungerar.</li>
          <li>Vi får lägga till, ändra och ta bort recept. Att ett recept tas bort är inte ett avtalsbrott från vår sida och ger ingen rätt till återbetalning.</li>
        </ul>

        <h2 id="allergener">7. Allergener och näring</h2>
        <p>
          Allergener (EU:s 14 allergener), vegetariskt/veganskt och näringsvärden härleds automatiskt ur
          ingredienslistan. De är inte kontrollerade av någon människa, vilket markeras med <code>verified: false</code>.
          Uppgifterna kan vara ofullständiga eller fel, till exempel om en ingrediens tolkats fel eller om en produkt
          innehåller spår av allergener.
        </p>
        <p>
          Du ansvarar för att dina slutanvändare får veta detta. Visar du allergener eller näringsvärden ska du visa en
          tydlig reservation, till exempel: &quot;Allergener är beräknade automatiskt och kan vara fel. Kontrollera alltid
          förpackningen.&quot; Uppgifterna är inte medicinska råd och får inte vara det enda underlaget för någon med
          allergi eller särskild kost.
        </p>

        <h2 id="tillganglighet">8. Tillgänglighet och ändringar i API:t</h2>
        <ul>
          <li>Vi strävar efter att API:t ska vara tillgängligt dygnet runt men lämnar ingen garanti om tillgänglighet på nivåerna utan nyckel, Free, Indie och Pro.</li>
          <li>På Business är målet 99,9 % tillgänglighet per kalendermånad, mätt på <code>/api/v1</code> och exklusive planerat underhåll som aviserats i förväg. Når vi inte målet kan du inom 30 dagar begära en kreditering på nästa faktura, i proportion till hur länge tjänsten var otillgänglig utöver målet, som mest en månadsavgift. Krediteringen är din enda ersättning för otillgänglighet.</li>
          <li>Vi kan ändra gränser, fält och format med 30 dagars varsel via e-post eller på <Link href="/nyheter">/nyheter</Link>. Ändringar som bryter befintliga integrationer får en ny version (<code>/v2</code>) och den gamla versionen finns kvar i minst 90 dagar.</li>
          <li>Vi kan göra akuta ändringar utan varsel om det behövs av säkerhetsskäl eller för att följa lag.</li>
        </ul>

        <h2 id="betalning">9. Pris, betalning och uppsägning</h2>
        <ul>
          <li>Betalda nivåer är abonnemang som betalas månadsvis i förskott via Stripe. Priserna på <Link href="/priser">/priser</Link> anges exklusive moms om inget annat står.</li>
          <li>Abonnemanget förnyas automatiskt varje månad tills det sägs upp. Ingen bindningstid.</li>
          <li>Du säger upp eller byter nivå under &quot;Hantera abonnemang&quot; på <Link href="/konto">/konto</Link>. En uppsägning gäller vid slutet av den betalda perioden. Påbörjad period återbetalas inte. Vid byte av nivå räknas mellanskillnaden av proportionellt.</li>
          <li>Om betalningen uteblir pausas nyckeln tills betalningen är klar. Är betalningen inte klar inom 14 dagar kan abonnemanget avslutas.</li>
          <li>Vi kan ändra priserna med 30 dagars varsel. Det nya priset gäller från nästa period efter varselt. Vill du inte fortsätta kan du säga upp abonnemanget innan dess.</li>
          <li>Köper du som konsument har du ångerrätt i 14 dagar enligt distansavtalslagen. Börjar du använda en betald nyckel under ångerfristen betalar du för den tid du hunnit använda tjänsten.</li>
        </ul>

        <h2 id="avstangning">10. Avstängning</h2>
        <p>
          Vi får stänga av eller begränsa en nyckel direkt om du bryter mot villkoren, om nyckeln missbrukas eller
          läckt, om användningen hotar tjänstens säkerhet eller drift, eller om vi är skyldiga att göra det enligt lag.
          Vid allvarliga eller upprepade brott får vi säga upp avtalet med omedelbar verkan, utan återbetalning. Om det är
          möjligt meddelar vi dig först och ger dig chansen att rätta till det.
        </p>

        <h2 id="ansvar">11. Ansvar</h2>
        <ul>
          <li>Tjänsten och datan tillhandahålls i befintligt skick. Vi lämnar inga garantier utöver det som uttryckligen står i villkoren.</li>
          <li>Vi ansvarar inte för indirekta skador eller följdskador, till exempel utebliven vinst, förlorad data eller anspråk från dina slutanvändare.</li>
          <li>Vårt sammanlagda ansvar under ett år är begränsat till det du har betalat för tjänsten de senaste 12 månaderna. För nivåerna utan nyckel och Free är ansvaret begränsat till 500 kr.</li>
          <li>Begränsningarna gäller inte vid uppsåt eller grov vårdslöshet, eller där ansvaret inte får begränsas enligt lag.</li>
          <li>Du ansvarar för hur du använder och visar datan i din tjänst och håller oss skadeslösa om du brutit mot villkoren och det leder till krav mot oss.</li>
        </ul>

        <h2 id="personuppgifter">12. Personuppgifter</h2>
        <p>
          Hur vi behandlar personuppgifter står i <Link href="/integritet">integritetspolicyn</Link>. API:t skickar inga
          personuppgifter om dina slutanvändare till oss, och du ska inte skicka sådana uppgifter i anropen.
        </p>

        <h2 id="andringar">13. Ändringar av villkoren</h2>
        <p>
          Vi kan ändra villkoren. Väsentliga ändringar meddelar vi minst 30 dagar i förväg via e-post till adressen på
          ditt konto. Fortsätter du använda tjänsten efter att ändringen trätt i kraft gäller de nya villkoren. Vill du
          inte godta ändringen kan du säga upp abonnemanget innan dess. Datumet överst visar när villkoren senast
          ändrades.
        </p>

        <h2 id="tvist">14. Tillämplig lag och tvister</h2>
        <p>
          Svensk lag gäller för villkoren. Tvister avgörs av svensk allmän domstol, om vi inte kommer överens om något
          annat. Är du konsument kan du också vända dig till Allmänna reklamationsnämnden (ARN).
        </p>

        <h2 id="kontakt">15. Kontakt och begäran om borttagning</h2>
        <p>
          Frågor om villkoren, avtal eller datalicens: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
        <p>
          <strong>Är du en receptkälla eller rättighetsinnehavare</strong> och vill att ett recept tas bort? Mejla{" "}
          <a href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Begäran om borttagning")}`}>{CONTACT_EMAIL}</a>{" "}
          med länk till receptet hos oss eller hos källan. Vi tar bort det inom 5 arbetsdagar, och det hämtas inte in igen.
        </p>
      </article>
    </div>
  );
}
