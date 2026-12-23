# Slutformat för data (`data/final/`)

JSON-filer som `scripts/load.ts` läser och upsertar till Postgres. Receptdatan ingår inte i det här repot.

```
data/final/
  ingredients.json          # en fil med alla ingredienser
  recipes/<slug>.json       # en fil per recept
```

## `data/final/recipes/<slug>.json`

```jsonc
{
  "slug": "kottbullar-med-potatismos",        // unik, url-säker, a–z 0–9 och bindestreck
  "title": "Köttbullar med potatismos",
  "description": "Klassiska svenska köttbullar ...", // egen omskriven text
  "servings": 4,
  "total_minutes": 45,
  "active_minutes": 30,                       // valfri (null)
  "difficulty": "latt",                       // latt | medel | svar
  "category": "huvudratt",                    // fri text-slug, t.ex. huvudratt | forratt | efterratt | bakning | sallad | soppa | tillbehor | dryck | frukost
  "cuisine": "svensk",                        // valfri (null)
  "tags": ["klassiker", "barnvanlig", "notfarsk"],
  "source": {
    "name": "Exempel",                            // matchar/skapar rad i `sources`
    "url": "https://example.com/recept/...",   // originalreceptets URL
    "base_url": "https://example.com",         // valfri
    "license_note": "Fakta extraherade, text omskriven"   // valfri
  },
  "text_status": "rewritten",                 // rewritten | original_facts_only
  "verified": false,                          // valfri, default false
  "image_url": null,                          // valfri – egen bild eller null (vi hotlinkar inte källbilder)
  "ingredients": [
    {
      "raw_text": "500 g blandfärs",
      "amount": 500,                          // tal eller null
      "unit": "g",                            // g | kg | dl | l | msk | tsk | krm | st | pkt | burk | ... eller null
      "ingredient_slug": "blandfars",         // slug i ingredients.json, eller null om okänd
      "note": null,                           // t.ex. "finhackad"
      "group": null                           // t.ex. "Till såsen"
    }
  ],
  "steps": [
    { "text": "Blanda färsen med ...", "timer_seconds": null },
    { "text": "Stek köttbullarna ...", "timer_seconds": 600 }
  ],
  "nutrition": {                              // valfri
    "per": "portion",                         // portion | 100g
    "kcal": 650, "protein_g": 32, "fat_g": 35, "carbs_g": 48, "fiber_g": 4, "salt_g": 2.1
  }
}
```

## `data/final/ingredients.json`

```jsonc
[
  {
    "slug": "blandfars",
    "name_sv": "Blandfärs",
    "category": "kott_chark",   // frukt_gront | kott_chark | fisk | mejeri | skafferi | frys | brod | dryck | ovrigt
    "allergens": [],            // delmängd av EU14: gluten, kraftdjur, agg, fisk, jordnotter, soja, mjolk, notter, selleri, senap, sesam, svaveldioxid, lupin, blotdjur
    "default_unit": "g",
    "density_g_per_dl": null,   // valfri
    "livsmedelsverket_id": null,// valfri
    "aliases": ["blandfärs", "köttfärs blandad"]
  }
]
```

## Laddning

```bash
DATABASE_URL=... pnpm db:push   # skapa tabeller
DATABASE_URL=... pnpm db:load   # upsert ingredienser + recept
```

Laddaren är idempotent: ingredienser upsertas på `slug`, alias på `alias`, recept på `slug`
(recipe_ingredients och recipe_steps raderas och skrivs om för varje recept).
