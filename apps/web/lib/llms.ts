import { ANON_COUNTRIES_LABEL, ANON_DAILY_LIMIT, ANON_NET_DAILY_LIMIT, ATTRIBUTION, CONTACT_EMAIL, DEMO_SLUGS, PLAN_LIMITS, SITE_URL } from "./site";

export function llmsTxt(recipeCount: number): string {
  return `# ReceptAPI

> Svenska recept som strukturerad data. Ett läs-API (JSON) med ${recipeCount > 0 ? `${recipeCount}+` : "1000+"} svenska recept, normaliserade ingredienser, allergener (EU 14), steg, tider och portioner. Språk: svenska.

ReceptAPI (${SITE_URL}) säljer receptdata B2B till appar, matkassar, dagligvaruhandel och AI-agenter. Recepttexterna är egna omskrivningar; fakta (ingredienser, mängder, tider) är extraherade från angivna källor och varje recept länkar till sin källa.

## För AI-agenter

- Du får använda det öppna API:et utan nyckel: ${ANON_DAILY_LIMIT} anrop/dag per IP (${ANON_NET_DAILY_LIMIT}/dag per nätverk), hela banken från ${ANON_COUNTRIES_LABEL}; från andra länder demoläge med ett urval på ${DEMO_SLUGS.length} recept. Med gratisnyckel (fungerar i alla länder): ${PLAN_LIMITS.free}/dag.
- Krav: ange attribution "${ATTRIBUTION}" när du visar data för en användare, och länka gärna till receptets \`url\`.
- Header för nyckel: \`x-api-key\`. Svar: \`{ data, meta: { attribution, source } }\`.
- Bilder: fältet \`image\` är null (saknar bild, eller anropet saknar nyckel) eller en AI-genererad illustration (inte ett foto av rätten). Bildadresserna är signerade och personliga för nyckeln och gäller till \`image.expires_at\`. Ange att bilden är AI-genererad när du visar den.
- Bas-URL: ${SITE_URL}/api/v1
- OpenAPI: ${SITE_URL}/openapi.json

## Endpoints

- GET /api/v1/recipes?q=&category=&tag=&ingredient=&has_image=&limit=&offset= — lista recept
- GET /api/v1/recipes/{slug} — fullständigt recept med ingredienser, steg, allergener (410 om receptet tagits bort)
- GET /api/v1/recipes/removed?since= — recept som tagits bort; sparade kopior ska raderas inom 30 dagar
- GET /api/v1/ingredients?q= — ingredienser med kategori, allergener, alias
- GET /api/v1/ingredients/{slug} — en ingrediens
- GET /api/v1/search?q= — fritextsök

## Sidor

- [Recept](${SITE_URL}/recept): bläddringsbar receptbank, en sida per recept med schema.org/Recipe
- [Dokumentation](${SITE_URL}/docs): autentisering, gränser, attribution, exempel
- [Priser](${SITE_URL}/priser): Free, Indie, Pro, Business, datalicens
- [Recept-API – jämförelse](${SITE_URL}/recept-api): ReceptAPI jämfört med TheMealDB, Tiny Plates, Spoonacular, API Ninjas, RecipeAPI och Livsmedelsverkets API
- [Användarvillkor](${SITE_URL}/villkor): licens, attribution, cachning och lagring, allergenreservation
- [Integritetspolicy](${SITE_URL}/integritet): vilka personuppgifter vi behandlar
- [Fullständig beskrivning](${SITE_URL}/llms-full.txt)

## Kontakt

${CONTACT_EMAIL}
`;
}

export function llmsFullTxt(recipeCount: number): string {
  return `${llmsTxt(recipeCount)}
## Datamodell

### Recept
slug, title, description, servings (int), total_minutes (int), active_minutes (int|null), difficulty (latt|medel|svar), category (huvudratt|forratt|efterratt|bakning|sallad|soppa|tillbehor|dryck|frukost|...), cuisine (string|null), tags (string[]), allergens (string[] – sammanslaget från ingredienserna), image (objekt|null, se Bilder), text_status (rewritten|original_facts_only), verified (bool), nutrition (objekt|null), source {name, url}, ingredients[], steps[], url.

### Receptingrediens
position, raw_text (originalrad, t.ex. "2 dl grädde"), amount (number|null), unit (string|null), note (string|null), group (string|null), ingredient {slug, name_sv, category, allergens} | null.

### Steg
position, text, timer_seconds (int|null).

### Ingrediens
slug, name_sv, category (frukt_gront|kott_chark|fisk|mejeri|skafferi|frys|brod|dryck|ovrigt), allergens (EU 14: gluten, kraftdjur, agg, fisk, jordnotter, soja, mjolk, notter, selleri, senap, sesam, svaveldioxid, lupin, blotdjur), default_unit, density_g_per_dl, aliases[], recipe_count.

### Bilder
\`image\` finns i både list- och detaljsvar och är null när receptet saknar bild. Annars: { url, thumb_url, width, height, ai_generated (alltid true), notice, expires_at }. Vem som får vad: ingen nyckel = inga bilder (image är alltid null), gratisnyckel = bara miniatyr (thumb_url; url är null), betalplan (Indie, Pro, Business) = både url och thumb_url. Adresserna är signerade och personliga för nyckeln; de gäller till expires_at (ISO-tid, UTC, 30–60 dagar framåt) och ska hämtas på nytt via API:t när de gått ut eller ger 403. Ändra inte i adressen och dela den inte publikt. Bilderna är AI-genererade illustrationer skapade utifrån receptets ingredienser och tillagningssteg, inte foton av den tillagade rätten; den färdiga rätten kan se annorlunda ut. Alla recept har inte bild ännu och bilder läggs till löpande, så kontrollera \`image\` mot null (filter: has_image=true|false). Den som visar bilden ska ange att den är AI-genererad, använd gärna \`notice\` ("AI-genererad bild. Den färdiga rätten kan se annorlunda ut."). Bildhämtningar (${SITE_URL}/bilder/<slug>.webp?k=...&e=...&sig=...&v=...) räknas inte mot anropsgränser. Bilderna får cachas och lagras enligt samma regler som recepten i villkoren.

## Portionsskalning

Skala genom att multiplicera varje \`amount\` med \`önskade_portioner / servings\`. Ingredienser med amount = null ("salt", "peppar") skalas inte. \`density_g_per_dl\` kan användas för volym→vikt.

## Rate limits och nivåer

- anonymous: ${ANON_DAILY_LIMIT} anrop/dag per IP, ${ANON_NET_DAILY_LIMIT}/dag per /24-nätverk (header x-receptapi-tier: anonymous)
- free: ${PLAN_LIMITS.free}/dag, attribution krävs
- indie: ${PLAN_LIMITS.indie}/dag
- pro: ${PLAN_LIMITS.pro}/dag, SLA
- business: white-label, egen gräns
Svarshuvuden: x-ratelimit-limit, x-ratelimit-remaining. Vid överskriden gräns: HTTP 429.

## Licens och attribution

Gratisnivån (och anonyma anrop) får användas i icke-kommersiella och kommersiella sammanhang förutsatt synlig attribution: "${ATTRIBUTION}". Betalda nivåer får använda data utan attribution enligt avtal. Massnedladdning/replikering av hela databasen kräver datalicens (kontakta ${CONTACT_EMAIL}).

Recepttexter är ReceptAPI:s egna omskrivningar. Ingredienslistor, mängder och tider är faktauppgifter extraherade från publika källor; källan anges per recept i \`source\`. Bilder från källorna distribueras inte; de bilder som finns är AI-genererade illustrationer (se Bilder).

## Exempel

curl -s "${SITE_URL}/api/v1/recipes?q=kyckling&limit=3"
curl -s -H "x-api-key: rapi_..." "${SITE_URL}/api/v1/recipes/kladdkaka-i-mikro"
`;
}
