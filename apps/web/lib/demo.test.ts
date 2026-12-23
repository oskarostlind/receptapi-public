/**
 * Enhetstester för demoläget utan databas (minnesgräns + filtrering i minnet).
 * Kör från apps/web:  ../../packages/db/node_modules/.bin/tsx --test lib/demo.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DemoLimiter, filterDemoRecipes, filterIngredients, filterRemoved, type DemoRecipe, type IngredientRow } from "./demo";

describe("DemoLimiter", () => {
  it("släpper igenom upp till gränsen per IP och dygn, sedan nej", () => {
    const l = new DemoLimiter(3);
    const day = "2026-12-05";
    assert.deepEqual(l.hit("1.1.1.1", day), { accepted: true, used: 1 });
    assert.deepEqual(l.hit("1.1.1.1", day), { accepted: true, used: 2 });
    assert.deepEqual(l.hit("1.1.1.1", day), { accepted: true, used: 3 });
    assert.deepEqual(l.hit("1.1.1.1", day), { accepted: false, used: 4 });
    // Annan IP påverkas inte.
    assert.deepEqual(l.hit("2.2.2.2", day), { accepted: true, used: 1 });
  });

  it("nollställs vid dygnsskifte", () => {
    const l = new DemoLimiter(1);
    assert.equal(l.hit("1.1.1.1", "2026-12-05").accepted, true);
    assert.equal(l.hit("1.1.1.1", "2026-12-05").accepted, false);
    assert.equal(l.hit("1.1.1.1", "2026-12-06").accepted, true);
    assert.equal(l.size, 1);
  });

  it("har ett tak på antal poster (äldsta tas bort först)", () => {
    const l = new DemoLimiter(5, 3);
    const day = "2026-12-05";
    for (const ip of ["a", "b", "c", "d", "e"]) l.hit(ip, day);
    assert.equal(l.size, 3);
    l.hit("c", day); // befintlig post: ingen utträngning
    assert.equal(l.size, 3);
    assert.deepEqual(l.hit("a", day), { accepted: true, used: 1 }); // "a" trängdes ut tidigare
  });
});

function recipe(slug: string, o: { title?: string; description?: string; category?: string; tags?: string[]; imageKey?: string | null; lines?: [string, string | null][] } = {}): DemoRecipe {
  const item = {
    id: 1,
    slug,
    title: o.title ?? slug,
    description: o.description ?? "",
    servings: 4,
    totalMinutes: 30,
    difficulty: "medel",
    category: o.category ?? "huvudratt",
    cuisine: null,
    tags: o.tags ?? [],
    imageUrl: null,
    imageKey: o.imageKey ?? null,
    imageWidth: null,
    imageHeight: null,
    imageCreatedAt: null,
    updatedAt: new Date(0),
  } as unknown as DemoRecipe["item"];
  const full = {
    ...item,
    ingredients: (o.lines ?? []).map(([rawText, slug]) => ({ rawText, ingredient: slug ? { slug } : null })),
  } as unknown as DemoRecipe["full"];
  return { item, full };
}

const SAMPLE: DemoRecipe[] = [
  recipe("aggsallad", { title: "Äggsallad", category: "tillbehor", tags: ["snabbt"], lines: [["4 ägg", "agg"], ["1 dl majonnäs", "majonnas"]] }),
  recipe("kladdkaka-i-mikro", { title: "Kladdkaka i mikro", category: "efterratt", tags: ["choklad", "Snabbt"], imageKey: "recipes/kladdkaka.webp", lines: [["2 ägg", "agg"], ["3 dl strösocker", "strosocker"]] }),
  recipe("laxsoppa", { title: "Laxsoppa med savojkål", description: "Krämig SOPPA", category: "soppa", lines: [["400 g lax", "lax"]] }),
];
const slugs = (r: { items: { slug: string }[] }) => r.items.map((i) => i.slug);

describe("filterDemoRecipes", () => {
  it("utan filter: allt i inordning, total = antal", () => {
    const r = filterDemoRecipes(SAMPLE, {});
    assert.deepEqual(slugs(r), ["aggsallad", "kladdkaka-i-mikro", "laxsoppa"]);
    assert.equal(r.total, 3);
  });

  it("q matchar titel, beskrivning, tagg och ingrediensrad skiftlägesokänsligt", () => {
    assert.deepEqual(slugs(filterDemoRecipes(SAMPLE, { q: "ÄGG" })), ["aggsallad", "kladdkaka-i-mikro"]); // titel + rad
    assert.deepEqual(slugs(filterDemoRecipes(SAMPLE, { q: "soppa" })), ["laxsoppa"]);
    assert.deepEqual(slugs(filterDemoRecipes(SAMPLE, { q: "krämig" })), ["laxsoppa"]); // beskrivning
    assert.deepEqual(slugs(filterDemoRecipes(SAMPLE, { q: "chok" })), ["kladdkaka-i-mikro"]); // tagg (delsträng)
    assert.deepEqual(slugs(filterDemoRecipes(SAMPLE, { q: "strösocker" })), ["kladdkaka-i-mikro"]);
    assert.deepEqual(slugs(filterDemoRecipes(SAMPLE, { q: "50%" })), []); // % är bokstavligt, som escapeLike
  });

  it("category, tag (exakt), ingredient och has_image", () => {
    assert.deepEqual(slugs(filterDemoRecipes(SAMPLE, { category: "soppa" })), ["laxsoppa"]);
    assert.deepEqual(slugs(filterDemoRecipes(SAMPLE, { tag: "snabbt" })), ["aggsallad"]); // = ANY(tags) är skiftlägeskänsligt
    assert.deepEqual(slugs(filterDemoRecipes(SAMPLE, { ingredient: "agg" })), ["aggsallad", "kladdkaka-i-mikro"]);
    assert.deepEqual(slugs(filterDemoRecipes(SAMPLE, { hasImage: true })), ["kladdkaka-i-mikro"]);
    assert.deepEqual(slugs(filterDemoRecipes(SAMPLE, { hasImage: false })), ["aggsallad", "laxsoppa"]);
    assert.deepEqual(slugs(filterDemoRecipes(SAMPLE, { ingredient: "agg", category: "efterratt" })), ["kladdkaka-i-mikro"]);
  });

  it("paginering efter filtrering, total räknas på filtrerat", () => {
    const r = filterDemoRecipes(SAMPLE, { ingredient: "agg", limit: 1, offset: 1 });
    assert.deepEqual(slugs(r), ["kladdkaka-i-mikro"]);
    assert.equal(r.total, 2);
    assert.deepEqual(slugs(filterDemoRecipes(SAMPLE, { offset: 10 })), []);
    assert.equal(filterDemoRecipes(SAMPLE, { limit: 0 }).items.length, 1); // klämd till 1 som listRecipes
  });
});

describe("filterIngredients", () => {
  const ING = [
    { slug: "agg", nameSv: "Ägg", aliases: ["hönsägg"], recipeCount: 2 },
    { slug: "lax", nameSv: "Lax", aliases: [], recipeCount: 1 },
    { slug: "strosocker", nameSv: "Strösocker", aliases: ["socker"], recipeCount: 1 },
  ] as unknown as IngredientRow[];

  it("söker i namn och alias, paginerar och räknar total", () => {
    assert.deepEqual(filterIngredients(ING, "ÄGG").items.map((i) => i.slug), ["agg"]);
    assert.deepEqual(filterIngredients(ING, "socker").items.map((i) => i.slug), ["strosocker"]);
    const r = filterIngredients(ING, undefined, 2, 1);
    assert.deepEqual(r.items.map((i) => i.slug), ["lax", "strosocker"]);
    assert.equal(r.total, 3);
  });
});

describe("filterRemoved", () => {
  const rows = [
    { slug: "a", title: null, reason: "other", removedAt: new Date("2026-11-01T00:00:00Z") },
    { slug: "b", title: "B", reason: "rights", removedAt: new Date("2026-11-10T00:00:00Z") },
  ];
  it("since är exklusiv (removed_at > since)", () => {
    assert.deepEqual(filterRemoved(rows, new Date("2026-11-01T00:00:00Z"), 100, 0).rows.map((r) => r.slug), ["b"]);
    assert.equal(filterRemoved(rows, undefined, 1, 0).total, 2);
  });
});
