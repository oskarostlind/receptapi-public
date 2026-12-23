import { SITE_URL, ANON_COUNTRIES_LABEL, ANON_DAILY_LIMIT, ANON_NET_DAILY_LIMIT, DEMO_DAILY_LIMIT, DEMO_SLUGS, PLAN_LIMITS } from "./site";

/** OpenAPI 3.1 document for the public read-only API. */
export function buildOpenApi() {
  const recipeListItem = {
    type: "object",
    properties: {
      slug: { type: "string" },
      title: { type: "string" },
      description: { type: "string" },
      servings: { type: "integer" },
      total_minutes: { type: "integer" },
      difficulty: { type: "string", enum: ["latt", "medel", "svar"] },
      category: { type: "string" },
      cuisine: { type: ["string", "null"] },
      tags: { type: "array", items: { type: "string" } },
      image_url: { type: ["string", "null"] },
      image: { $ref: "#/components/schemas/RecipeImage" },
      url: { type: "string", format: "uri" },
      api_url: { type: "string", format: "uri" },
      updated_at: { type: "string", format: "date-time" },
    },
  };
  const recipeImage = {
    type: ["object", "null"],
    description:
      "AI-genererad illustration skapad utifrån receptets ingredienser och tillagningssteg, inte ett foto av den tillagade rätten. null när receptet saknar bild, och alltid null för anrop utan API-nyckel; alla recept har inte bild ännu och bilder läggs till löpande. Adresserna är signerade och personliga för nyckeln, och gäller till expires_at (30–60 dagar); hämta nya adresser via API:t när de gått ut. Gratisnyckel får bara thumb_url (url är null); betalplaner (Indie, Pro, Business) får både url och thumb_url. Bilderna får cachas och lagras enligt samma regler som recepten (se villkoren); dela inte signerade adresser publikt. Den som visar bilden ska ange att den är AI-genererad (använd gärna notice).",
    properties: {
      url: { type: ["string", "null"], format: "uri", description: "Stora bilden (WebP), signerad adress. null för gratisnyckel. Ändra inte i adressen; v är cache-brytare som ändras när bilden byts ut." },
      thumb_url: { type: "string", format: "uri", description: "Miniatyr (WebP), signerad adress." },
      width: { type: "integer" },
      height: { type: "integer" },
      ai_generated: { type: "boolean", const: true },
      notice: { type: "string", example: "AI-genererad bild. Den färdiga rätten kan se annorlunda ut." },
      expires_at: { type: "string", format: "date-time", description: "När de signerade adresserna slutar gälla (UTC, 30–60 dagar framåt). Hämta nya adresser via API:t efteråt." },
    },
  };
  const ingredientRef = {
    type: ["object", "null"],
    properties: {
      slug: { type: "string" },
      name_sv: { type: "string" },
      category: { type: "string" },
      allergens: { type: "array", items: { $ref: "#/components/schemas/Allergen" } },
    },
  };
  const recipe = {
    allOf: [
      recipeListItem,
      {
        type: "object",
        properties: {
          active_minutes: { type: ["integer", "null"] },
          allergens: { type: "array", items: { $ref: "#/components/schemas/Allergen" } },
          text_status: { type: "string", enum: ["rewritten", "original_facts_only"] },
          verified: { type: "boolean" },
          nutrition: { type: ["object", "null"] },
          source: {
            type: "object",
            properties: { name: { type: ["string", "null"] }, url: { type: "string", format: "uri" } },
          },
          ingredients: {
            type: "array",
            items: {
              type: "object",
              properties: {
                position: { type: "integer" },
                raw_text: { type: "string" },
                amount: { type: ["number", "null"] },
                unit: { type: ["string", "null"] },
                note: { type: ["string", "null"] },
                group: { type: ["string", "null"] },
                ingredient: ingredientRef,
              },
            },
          },
          steps: {
            type: "array",
            items: {
              type: "object",
              properties: {
                position: { type: "integer" },
                text: { type: "string" },
                timer_seconds: { type: ["integer", "null"] },
              },
            },
          },
        },
      },
    ],
  };
  const ingredient = {
    type: "object",
    properties: {
      slug: { type: "string" },
      name_sv: { type: "string" },
      category: {
        type: "string",
        enum: ["frukt_gront", "kott_chark", "fisk", "mejeri", "skafferi", "frys", "brod", "dryck", "ovrigt"],
      },
      allergens: { type: "array", items: { $ref: "#/components/schemas/Allergen" } },
      default_unit: { type: ["string", "null"] },
      density_g_per_dl: { type: ["number", "null"] },
      livsmedelsverket_id: { type: ["string", "null"] },
      aliases: { type: "array", items: { type: "string" } },
      recipe_count: { type: "integer" },
      url: { type: "string", format: "uri" },
    },
  };
  const meta = {
    type: "object",
    required: ["attribution"],
    properties: {
      attribution: { type: "string", const: "Data från ReceptAPI – receptapi.se" },
      source: {},
      total: { type: "integer" },
      limit: { type: "integer" },
      offset: { type: "integer" },
      tier: { type: "string" },
    },
  };
  const envelope = (dataSchema: unknown) => ({
    type: "object",
    required: ["data", "meta"],
    properties: { data: dataSchema, meta: { $ref: "#/components/schemas/Meta" } },
  });
  const errorResponses = {
    "401": { description: "Ogiltig API-nyckel", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
    "403": { description: "Demoläge (utan nyckel utanför Norden): receptet ingår inte i urvalet – använd en gratisnyckel", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
    "429": { description: "Dagsgräns nådd", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
  };
  const rateHeaders = {
    "x-receptapi-tier": { schema: { type: "string" }, description: "anonymous | free | indie | pro | business" },
    "x-ratelimit-limit": { schema: { type: "integer" } },
    "x-ratelimit-remaining": { schema: { type: "integer" } },
  };
  const paging = [
    { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 48 } },
    { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
  ];

  return {
    openapi: "3.1.0",
    info: {
      title: "ReceptAPI",
      version: "1.0.0",
      summary: "Svenska recept som strukturerad data.",
      description:
        `Läs-API för svenska recept med ingredienser, allergener (EU 14), steg och portionsdata. ` +
        `Anonyma anrop: ${ANON_DAILY_LIMIT}/dag per IP, ${ANON_NET_DAILY_LIMIT}/dag per nätverk, hela banken från ${ANON_COUNTRIES_LABEL}; från övriga länder demoläge med ${DEMO_SLUGS.length} recept och ${DEMO_DAILY_LIMIT}/dag. Gratisnyckel: ${PLAN_LIMITS.free}/dag. ` +
        `All användning av gratisnivån kräver attribution: "Data från ReceptAPI – receptapi.se". ` +
        `Svar till en nyckel kan innehålla en osynlig märkning per nyckel (taggarnas ordning, hårt mellanslag eller tankstreck) för att spåra otillåten vidarespridning; receptens innehåll ändras aldrig.`,
      termsOfService: `${SITE_URL}/villkor`,
      contact: { name: "ReceptAPI", url: SITE_URL },
      license: { name: "ReceptAPI Data License", url: `${SITE_URL}/villkor#licens` },
    },
    servers: [{ url: `${SITE_URL}/api/v1` }],
    security: [{ ApiKey: [] }, {}],
    tags: [
      { name: "recipes", description: "Recept" },
      { name: "ingredients", description: "Ingredienser" },
      { name: "search", description: "Sök" },
    ],
    paths: {
      "/recipes": {
        get: {
          tags: ["recipes"],
          operationId: "listRecipes",
          summary: "Lista recept",
          parameters: [
            { name: "q", in: "query", schema: { type: "string" }, description: "Fritext i titel, beskrivning, taggar, ingredienser" },
            { name: "category", in: "query", schema: { type: "string" }, example: "huvudratt" },
            { name: "tag", in: "query", schema: { type: "string" }, example: "vegetariskt" },
            { name: "ingredient", in: "query", schema: { type: "string" }, description: "Ingrediens-slug", example: "kyckling" },
            { name: "has_image", in: "query", schema: { type: "boolean" }, description: "true = bara recept med bild, false = bara recept utan bild" },
            ...paging,
          ],
          responses: {
            "200": {
              description: "OK",
              headers: rateHeaders,
              content: { "application/json": { schema: envelope({ type: "array", items: { $ref: "#/components/schemas/RecipeListItem" } }) } },
            },
            ...errorResponses,
          },
        },
      },
      "/recipes/removed": {
        get: {
          tags: ["recipes"],
          operationId: "listRemovedRecipes",
          summary: "Recept som tagits bort",
          description:
            "Recept som tagits bort ur banken, äldst först. Har du sparat recept (veckoplaner, favoriter) ska du hämta listan minst en gång i veckan och radera dina kopior inom 30 dagar. Se https://receptapi.se/villkor#lagring.",
          parameters: [
            { name: "since", in: "query", schema: { type: "string", format: "date-time" }, description: "Bara borttagningar efter denna tidpunkt (ISO 8601)", example: "2026-11-01T00:00:00Z" },
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 1000, default: 100 } },
            { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
          ],
          responses: {
            "200": {
              description: "OK",
              headers: rateHeaders,
              content: { "application/json": { schema: envelope({ type: "array", items: { $ref: "#/components/schemas/RemovedRecipe" } }) } },
            },
            "400": { description: "Ogiltigt since-datum" },
            ...errorResponses,
          },
        },
      },
      "/recipes/{slug}": {
        get: {
          tags: ["recipes"],
          operationId: "getRecipe",
          summary: "Hämta ett recept",
          parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            "200": { description: "OK", headers: rateHeaders, content: { "application/json": { schema: envelope({ $ref: "#/components/schemas/Recipe" }) } } },
            "404": { description: "Hittades inte" },
            "410": { description: "Receptet har tagits bort. Radera sparade kopior inom 30 dagar." },
            ...errorResponses,
          },
        },
      },
      "/ingredients": {
        get: {
          tags: ["ingredients"],
          operationId: "listIngredients",
          summary: "Lista ingredienser",
          parameters: [{ name: "q", in: "query", schema: { type: "string" }, description: "Namn eller alias" }, ...paging],
          responses: {
            "200": { description: "OK", headers: rateHeaders, content: { "application/json": { schema: envelope({ type: "array", items: { $ref: "#/components/schemas/Ingredient" } }) } } },
            ...errorResponses,
          },
        },
      },
      "/ingredients/{slug}": {
        get: {
          tags: ["ingredients"],
          operationId: "getIngredient",
          summary: "Hämta en ingrediens",
          parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            "200": { description: "OK", headers: rateHeaders, content: { "application/json": { schema: envelope({ $ref: "#/components/schemas/Ingredient" }) } } },
            "404": { description: "Hittades inte" },
            ...errorResponses,
          },
        },
      },
      "/search": {
        get: {
          tags: ["search"],
          operationId: "search",
          summary: "Sök recept",
          parameters: [{ name: "q", in: "query", required: true, schema: { type: "string" } }, ...paging],
          responses: {
            "200": { description: "OK", headers: rateHeaders, content: { "application/json": { schema: envelope({ type: "array", items: { $ref: "#/components/schemas/RecipeListItem" } }) } } },
            "400": { description: "q saknas" },
            ...errorResponses,
          },
        },
      },
    },
    components: {
      securitySchemes: {
        ApiKey: { type: "apiKey", in: "header", name: "x-api-key" },
      },
      schemas: {
        Allergen: {
          type: "string",
          enum: ["gluten", "kraftdjur", "agg", "fisk", "jordnotter", "soja", "mjolk", "notter", "selleri", "senap", "sesam", "svaveldioxid", "lupin", "blotdjur"],
        },
        Meta: meta,
        Error: { type: "object", properties: { error: { type: "string" }, meta: { $ref: "#/components/schemas/Meta" } } },
        RecipeImage: recipeImage,
        RecipeListItem: recipeListItem,
        Recipe: recipe,
        Ingredient: ingredient,
        RemovedRecipe: {
          type: "object",
          required: ["slug", "reason", "removed_at"],
          properties: {
            slug: { type: "string" },
            title: { type: ["string", "null"] },
            reason: { type: "string", enum: ["source_request", "rights", "quality", "duplicate", "other"] },
            removed_at: { type: "string", format: "date-time" },
          },
        },
      },
    },
  };
}
