import type { Metadata } from "next";
import Link from "next/link";
import { CodeBlock } from "@/components/code-block";
import { ANON_COUNTRIES_LABEL, ANON_DAILY_LIMIT, ANON_NET_DAILY_LIMIT, ATTRIBUTION, CONTACT_EMAIL, DEMO_DAILY_LIMIT, DEMO_SLUGS, PLAN_LIMITS, SITE_URL, pageSeo } from "@/lib/site";

export const metadata: Metadata = {
  title: "API-dokumentation",
  description: "Endpoints, autentisering, gränser och attribution för ReceptAPI v1.",
  ...pageSeo("/docs"),
};

const toc = [
  ["#kom-igang", "Kom igång"],
  ["#skaffa-nyckel", "Skaffa nyckel"],
  ["#auth", "Autentisering"],
  ["#granser", "Gränser"],
  ["#svar", "Svarsformat"],
  ["#endpoints", "Endpoints"],
  ["#skalning", "Portionsskalning"],
  ["#attribution", "Attribution"],
  ["#licens", "Licens och villkor"],
];

export default function DocsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16 lg:grid lg:grid-cols-[200px_1fr] lg:gap-12">
      <nav aria-label="Innehåll" className="mb-8 lg:mb-0 lg:sticky lg:top-20 lg:self-start text-sm">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 lg:block lg:space-y-2">
          {toc.map(([href, label]) => (
            <li key={href}>
              <a href={href} className="text-muted hover:text-ink">{label}</a>
            </li>
          ))}
          <li className="pt-2"><a href="/openapi.json" className="text-accent">openapi.json</a></li>
          <li><a href="/llms-full.txt" className="text-accent">llms-full.txt</a></li>
        </ul>
      </nav>

      <article className="prose-sv min-w-0">
        <h1 className="text-4xl sm:text-5xl mb-4">API v1</h1>
        <p className="text-muted">
          Ett läs-API för svenska recept. Bas-URL <code>{SITE_URL}/api/v1</code>. Alla svar är JSON i UTF-8, CORS är
          påslaget för alla origin. Specifikationen finns som <a href="/openapi.json">OpenAPI 3.1</a>.
        </p>

        <h2 id="kom-igang">Kom igång</h2>
        <p>Utan nyckel får du {ANON_DAILY_LIMIT} anrop per dag och IP-adress (högst {ANON_NET_DAILY_LIMIT} per dag för hela nätverket). Från {ANON_COUNTRIES_LABEL} ger anrop utan nyckel hela banken. Från andra länder körs de i demoläge: ett urval på {DEMO_SLUGS.length} recept och högst {DEMO_DAILY_LIMIT} anrop per dag (<code>meta.demo</code> i svaret). En gratisnyckel ger hela banken i alla länder. Prova direkt:</p>
        <CodeBlock label="curl">{`curl -s "${SITE_URL}/api/v1/search?q=lax&limit=2"`}</CodeBlock>
        <p>
          Vill du ha fler anrop skaffar du en nyckel på <Link href="/priser">prissidan</Link>. Nyckeln visas en gång
          och lagras bara som hash hos oss.
        </p>

        <h2 id="skaffa-nyckel">Skaffa nyckel</h2>
        <p>
          På <Link href="/priser">/priser</Link> väljer du nivå. Free ger en nyckel direkt mot e-postadress (en per
          adress). Indie, Pro och Business betalas med kort via Stripe; efter köpet landar du på <code>/konto</code>{" "}
          där nyckeln visas en enda gång. Prenumerationen löper månadsvis utan bindningstid. Om betalningen uteblir
          får nyckeln status <code>past_due</code> och svarar <code>401</code> tills den är reglerad; sägs
          prenumerationen upp stängs nyckeln av.
        </p>

        <h2 id="auth">Autentisering</h2>
        <p>Skicka nyckeln i headern <code>x-api-key</code>. Nycklar börjar med <code>rapi_</code>.</p>
        <CodeBlock label="curl">{`curl -s -H "x-api-key: rapi_0123abcd…" "${SITE_URL}/api/v1/recipes?limit=5"`}</CodeBlock>
        <p>
          Ogiltig eller inaktiverad nyckel ger <code>401</code>. Utan header behandlas anropet som anonymt.
        </p>

        <h2 id="granser">Gränser</h2>
        <table>
          <thead><tr><th>Nivå</th><th>Anrop/dag</th><th>Attribution</th></tr></thead>
          <tbody>
            <tr><td>anonymous (ingen nyckel)</td><td>{ANON_DAILY_LIMIT} per IP, {ANON_NET_DAILY_LIMIT} per nätverk</td><td>Krävs</td></tr>
            <tr><td>free</td><td>{PLAN_LIMITS.free}</td><td>Krävs</td></tr>
            <tr><td>indie</td><td>{PLAN_LIMITS.indie.toLocaleString("sv-SE")}</td><td>Nej</td></tr>
            <tr><td>pro</td><td>{PLAN_LIMITS.pro.toLocaleString("sv-SE")}</td><td>Nej</td></tr>
            <tr><td>business</td><td>Enligt avtal</td><td>Nej</td></tr>
          </tbody>
        </table>
        <p>
          Gränsen nollställs vid midnatt UTC. Varje svar har <code>x-receptapi-tier</code>,{" "}
          <code>x-ratelimit-limit</code> och <code>x-ratelimit-remaining</code>. När gränsen är nådd svarar vi{" "}
          <code>429</code> med ett felmeddelande i <code>error</code>.
        </p>

        <h2 id="svar">Svarsformat</h2>
        <p>Alla lyckade svar har formen <code>{"{ data, meta }"}</code>. <code>meta.attribution</code> finns alltid med.</p>
        <CodeBlock label="200 OK">{`{
  "data": [ … ],
  "meta": {
    "attribution": "${ATTRIBUTION}",
    "total": 1043,
    "limit": 48,
    "offset": 0,
    "tier": "free"
  }
}`}</CodeBlock>
        <CodeBlock label="429 Too Many Requests">{`{
  "error": "Dagsgränsen (100 anrop) är nådd. Uppgradera på ${SITE_URL}/priser.",
  "meta": { "attribution": "${ATTRIBUTION}" }
}`}</CodeBlock>

        <h2 id="endpoints">Endpoints</h2>

        <h3><code>GET /recipes</code></h3>
        <p>Lista recept. Sorteras på titel.</p>
        <table>
          <thead><tr><th>Parameter</th><th>Beskrivning</th></tr></thead>
          <tbody>
            <tr><td><code>q</code></td><td>Fritext i titel, beskrivning, taggar och ingrediensrader</td></tr>
            <tr><td><code>category</code></td><td>t.ex. <code>huvudratt</code>, <code>efterratt</code>, <code>bakning</code></td></tr>
            <tr><td><code>tag</code></td><td>Exakt tagg, t.ex. <code>vegetarisk</code></td></tr>
            <tr><td><code>ingredient</code></td><td>Ingrediens-slug, t.ex. <code>kyckling</code></td></tr>
            <tr><td><code>has_image</code></td><td><code>true</code> = bara recept med bild, <code>false</code> = bara utan (valfri)</td></tr>
            <tr><td><code>limit</code></td><td>1–100, standard 48</td></tr>
            <tr><td><code>offset</code></td><td>Standard 0</td></tr>
          </tbody>
        </table>
        <CodeBlock label={`GET /recipes?q=kladdkaka&limit=1`}>{`{
  "data": [
    {
      "slug": "kladdkaka-i-mikro",
      "title": "Kladdkaka i mikro",
      "description": "Kladdkaka som lagas i mikron på fem minuter …",
      "servings": 4,
      "total_minutes": 15,
      "difficulty": "latt",
      "category": "bakning",
      "cuisine": null,
      "tags": ["kladdkaka", "snabbt", "vegetariskt"],
      "image_url": null,
      "image": null,
      "url": "${SITE_URL}/recept/kladdkaka-i-mikro",
      "api_url": "${SITE_URL}/api/v1/recipes/kladdkaka-i-mikro",
      "updated_at": "2026-10-15T18:00:00.000Z"
    }
  ],
  "meta": { "attribution": "${ATTRIBUTION}", "total": 112, "limit": 1, "offset": 0, "tier": "anonymous" }
}`}</CodeBlock>

        <h3><code>GET /recipes/{"{slug}"}</code></h3>
        <p>Ett recept i sin helhet: ingredienser med parsade mängder, steg, allergener och källa.</p>
        <CodeBlock label="GET /recipes/kladdkaka-i-mikro">{`{
  "data": {
    "slug": "kladdkaka-i-mikro",
    "title": "Kladdkaka i mikro",
    "servings": 4,
    "total_minutes": 15,
    "active_minutes": null,
    "difficulty": "latt",
    "category": "bakning",
    "tags": ["kladdkaka", "snabbt", "vegetariskt"],
    "allergens": ["agg", "gluten", "mjolk"],
    "text_status": "rewritten",
    "verified": false,
    "nutrition": null,
    "source": { "name": "Tasteline", "url": "https://www.tasteline.com/…" },
    "ingredients": [
      {
        "position": 0,
        "raw_text": "3 dl strösocker",
        "amount": 3, "unit": "dl", "note": null, "group": null,
        "ingredient": { "slug": "strosocker", "name_sv": "Strösocker", "category": "skafferi", "allergens": [] }
      },
      …
    ],
    "steps": [
      …,
      { "position": 3, "text": "Mikra på full effekt i 5 minuter.", "timer_seconds": 300 }
    ],
    "url": "${SITE_URL}/recept/kladdkaka-i-mikro"
  },
  "meta": { "attribution": "${ATTRIBUTION}", "source": { "name": "Tasteline", "url": "https://www.tasteline.com/…" }, "tier": "free" }
}`}</CodeBlock>
        <p>
          Har receptet tagits bort svarar endpointen <code>410 Gone</code> med <code>removed.removed_at</code>. Radera då
          din sparade kopia.
        </p>

        <h3 id="removed"><code>GET /recipes/removed?since=</code></h3>
        <p>
          Recept som tagits bort ur banken, äldst först. <code>since</code> är en tidpunkt i ISO 8601 (valfri),{" "}
          <code>limit</code> max 1000. Sparar du recept, till exempel i veckoplaner eller favoriter, ska du hämta listan
          minst en gång i veckan och radera dina kopior inom 30 dagar. Spara tidpunkten för senaste hämtningen och skicka
          den som <code>since</code> nästa gång. Se <Link href="/villkor#lagring">villkoren</Link>.
        </p>
        <CodeBlock label="curl">{`curl -s -H "x-api-key: DIN_NYCKEL" "${SITE_URL}/api/v1/recipes/removed?since=2026-11-01T00:00:00Z"`}</CodeBlock>
        <CodeBlock label="svar">{`{
  "data": [
    { "slug": "exempelrecept", "title": "Exempelrecept", "reason": "source_request", "removed_at": "2026-11-27T09:12:00.000Z" }
  ],
  "meta": { "attribution": "${ATTRIBUTION}", "total": 1, "limit": 100, "offset": 0, "since": "2026-11-01T00:00:00.000Z", "tier": "indie" }
}`}</CodeBlock>

        <h3><code>GET /ingredients</code></h3>
        <p>Lista ingredienser. <code>q</code> matchar namn och alias. <code>limit</code> max 100.</p>
        <CodeBlock label="GET /ingredients?q=grädde">{`{
  "data": [
    {
      "slug": "vispgradde",
      "name_sv": "Vispgrädde",
      "category": "mejeri",
      "allergens": ["mjolk"],
      "default_unit": "dl",
      "density_g_per_dl": 100,
      "livsmedelsverket_id": null,
      "url": "${SITE_URL}/ingredienser/vispgradde"
    }
  ],
  "meta": { "attribution": "${ATTRIBUTION}", "total": 3, "limit": 100, "offset": 0, "tier": "anonymous" }
}`}</CodeBlock>

        <h3><code>GET /ingredients/{"{slug}"}</code></h3>
        <p>En ingrediens med alias och antal recept den förekommer i (<code>recipe_count</code>).</p>

        <h3><code>GET /search?q=</code></h3>
        <p>
          Fritextsök över titlar, taggar och ingrediensrader. Samma svarsformat som <code>/recipes</code>.{" "}
          <code>q</code> är obligatorisk.
        </p>

        <h2 id="bilder">Bilder</h2>
        <p>
          Varje receptobjekt, i både listor och detaljsvar, har fältet <code>image</code>. Det är <code>null</code> när
          receptet saknar bild eller när anropet saknar nyckel, och annars ett objekt:
        </p>
        <CodeBlock label="image (betalplan)">{`"image": {
  "url": "${SITE_URL}/bilder/kladdkaka-i-mikro.webp?k=123&e=1798675200&sig=Qm9n…&v=abc123",
  "thumb_url": "${SITE_URL}/bilder/kladdkaka-i-mikro-thumb.webp?k=123&e=1798675200&sig=Zk3t…&v=abc123",
  "width": 1024,
  "height": 1024,
  "ai_generated": true,
  "notice": "AI-genererad bild. Den färdiga rätten kan se annorlunda ut.",
  "expires_at": "2026-12-31T00:00:00.000Z"
}`}</CodeBlock>
        <table>
          <thead><tr><th>Anrop</th><th>Vad <code>image</code> innehåller</th></tr></thead>
          <tbody>
            <tr><td>Ingen nyckel</td><td>Inga bilder: <code>image</code> är alltid <code>null</code>.</td></tr>
            <tr><td>Gratisnyckel (Free)</td><td>Miniatyr: <code>thumb_url</code> är satt, <code>url</code> är <code>null</code>. <code>width</code> och <code>height</code> beskriver den stora bilden.</td></tr>
            <tr><td>Indie, Pro, Business</td><td>Både <code>url</code> (stora bilden) och <code>thumb_url</code>.</td></tr>
          </tbody>
        </table>
        <ul>
          <li>Bilderna är <strong>AI-genererade illustrationer</strong> som skapats utifrån receptets ingredienser och tillagningssteg. De är inte foton av den tillagade rätten, och den färdiga rätten kan se annorlunda ut.</li>
          <li>Alla recept har inte bild ännu. Bilder läggs till löpande, så kontrollera alltid <code>image</code> mot <code>null</code>. Filtrera med <code>has_image=true</code> (fungerar även utan nyckel).</li>
          <li><strong>Den som visar bilden ska ange att den är AI-genererad.</strong> Visa gärna texten i <code>notice</code> intill bilden.</li>
          <li>
            Bildadresserna är <strong>signerade och personliga för din nyckel</strong>. De fungerar bara för nyckeln som hämtade dem, och bara så länge nyckeln är aktiv.
            De gäller till <code>expires_at</code> (alltid mellan 30 och 60 dagar framåt). När de har gått ut, eller om en hämtning ger 403, hämtar du nya adresser via API:t.
            Samma nyckel får samma adress för en bild under hela giltighetsperioden, så den går bra att cacha. Ändra inte i adressen: alla delar utom <code>v</code> ingår i signaturen.
          </li>
          <li>Bildhämtningar räknas inte mot din dagsgräns.</li>
          <li>Du får cacha och lagra bilderna enligt samma regler som recepten (se <Link href="/villkor#lagring">villkoren</Link>). Dela inte signerade adresser publikt: de är knutna till din nyckel.</li>
          <li>Fältet <code>image_url</code> är oförändrat (och <code>null</code>); källornas bilder ingår inte i tjänsten.</li>
        </ul>

        <h2 id="skalning">Portionsskalning</h2>
        <p>
          Multiplicera varje <code>amount</code> med <code>önskat / servings</code>. Rader med <code>amount: null</code>{" "}
          (&quot;salt&quot;, &quot;peppar&quot;) lämnas som de är. Använd <code>density_g_per_dl</code> på ingrediensen för att gå
          från volym till vikt.
        </p>
        <CodeBlock label="TypeScript">{`const factor = 6 / recipe.servings;
const scaled = recipe.ingredients.map((i) => ({
  ...i,
  amount: i.amount == null ? null : Math.round(i.amount * factor * 100) / 100,
}));`}</CodeBlock>

        <h2 id="attribution">Attribution</h2>
        <p>
          På nivåerna <em>anonymous</em> och <em>free</em> ska texten <strong>{ATTRIBUTION}</strong> visas synligt där
          datan används, med länk till <code>{SITE_URL}</code> eller till receptets <code>url</code>. Betalda nivåer är
          undantagna. Du får inte framställa datan som din egen, och du får inte ta bort källhänvisningen i{" "}
          <code>source</code> om du visar hela receptet.
        </p>

        <h2 id="licens">Licens och villkor</h2>
        <p>
          Det som gäller står i <Link href="/villkor">användarvillkoren</Link> och i{" "}
          <Link href="/integritet">integritetspolicyn</Link>. Kort sammanfattat:
        </p>
        <ul>
          <li>Recepttexter (beskrivningar, steg) är ReceptAPI:s egna omskrivningar och får användas enligt din nivå.</li>
          <li>Ingredienser, mängder och tider är faktauppgifter extraherade från publika källor; källan anges per recept.</li>
          <li>Bilder från källorna ingår inte och får inte hämtas via oss.</li>
          <li>Du får cacha svar i upp till 30 dagar och spara recept som dina användare själva valt (veckoplaner, favoriter) så länge du har en aktiv nyckel.</li>
          <li>Tas ett recept bort syns det i <a href="#removed"><code>/recipes/removed</code></a>; sparade kopior ska raderas inom 30 dagar.</li>
          <li>Allergener och näringsvärden är härledda automatiskt och inte kontrollerade (<code>verified: false</code>). Visa en tydlig reservation för dina användare.</li>
          <li>Massnedladdning eller replikering av hela banken kräver datalicens.</li>
          <li>
            Svar till en nyckel kan innehålla en osynlig märkning som är unik för nyckeln (taggarnas ordning, hårt eller
            vanligt mellanslag mellan tal och ord, bindestreck eller tankstreck i intervall som &quot;3–4&quot;). Den
            används för att spåra otillåten vidarespridning och ändrar aldrig receptens innehåll: mängder, enheter,
            ingredienser, allergener, tider och steg är alltid desamma. Behandla{" "}
            <code>U+00A0</code> som mellanslag och <code>–</code> som <code>-</code> om du jämför text. Se{" "}
            <Link href="/villkor#markning">villkoren</Link>.
          </li>
          <li>Vi kan ändra gränser och format med 30 dagars varsel; brytande ändringar får ny versionsprefix (<code>/v2</code>).</li>
          <li>AI-agenter och crawlers får använda gratisnivån med attribution. Se <a href="/llms.txt">llms.txt</a>.</li>
        </ul>
        <p id="villkor">
          Frågor om villkor och avtal: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </article>
    </div>
  );
}
