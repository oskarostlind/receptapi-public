/**
 * Datacachen lagrar JSON: Date blir strängar. Kontrollerar att återupplivningen
 * ger samma API-utdata och sidvärden som de okachade raderna.
 * Kör från apps/web:  ../../packages/db/node_modules/.bin/tsx --test lib/cached-queries.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { reviveListItem, reviveRecipe } from "./cached-queries";
import { imageUrls, serializeImage } from "./images";
import type { RecipeFull, RecipeListItem } from "./queries";
import { serializeRecipe, serializeRecipeListItem } from "./serialize";

const roundtrip = <T>(v: T): T => JSON.parse(JSON.stringify(v));

const full = {
  id: 7,
  slug: "pyttipanna",
  title: "Pyttipanna",
  description: "Klassiker",
  servings: 4,
  totalMinutes: 40,
  activeMinutes: null,
  difficulty: "latt",
  category: "huvudratt",
  cuisine: null,
  tags: ["vardag"],
  sourceId: 1,
  sourceUrl: "https://example.com/p",
  textStatus: "rewritten",
  verified: false,
  imageUrl: null,
  imageKey: "recipes/pyttipanna.webp",
  imageThumbKey: "recipes/pyttipanna-thumb.webp",
  imageModel: "m",
  imageGenerated: true,
  imageWidth: 1024,
  imageHeight: 768,
  imageCreatedAt: new Date("2026-12-01T10:11:12.345Z"),
  nutrition: { kcal: 500 },
  createdAt: new Date("2026-01-02T03:04:05.678Z"),
  updatedAt: new Date("2026-11-30T12:00:00.001Z"),
  source: { name: "Källa", baseUrl: "https://example.com" },
  ingredients: [{ id: 1, recipeId: 7, ingredientId: 3, position: 0, rawText: "500 g potatis", amount: "500", unit: "g", note: null, groupName: null, ingredient: { slug: "potatis", nameSv: "Potatis", category: "frukt_gront", allergens: [] } }],
  steps: [{ id: 1, recipeId: 7, position: 0, text: "Stek.", timerSeconds: 600 }],
  allergens: [],
} as unknown as RecipeFull;

describe("återupplivning efter JSON-cache", () => {
  it("serializeRecipe ger identisk JSON och Date-fälten är Date igen", () => {
    const revived = reviveRecipe(roundtrip(full));
    assert.ok(revived.createdAt instanceof Date && revived.updatedAt instanceof Date && revived.imageCreatedAt instanceof Date);
    assert.equal(JSON.stringify(serializeRecipe(revived)), JSON.stringify(serializeRecipe(full)));
    assert.deepEqual(imageUrls(revived), imageUrls(full));
    const access = { keyId: 5, variants: ["full", "thumb"] as const };
    const now = Date.parse("2026-12-05T00:00:00Z");
    assert.deepEqual(serializeImage(revived, access, now), serializeImage(full, access, now));
  });

  it("listrader: identisk JSON, imageCreatedAt null förblir null", () => {
    const item = { ...full, imageCreatedAt: null } as unknown as RecipeListItem;
    const revived = reviveListItem(roundtrip(item));
    assert.equal(revived.imageCreatedAt, null);
    assert.ok(revived.updatedAt instanceof Date);
    assert.equal(JSON.stringify(serializeRecipeListItem(revived)), JSON.stringify(serializeRecipeListItem(item)));
  });
});
