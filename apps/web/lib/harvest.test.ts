/**
 * Enhetstester för avtappningsdetekteringen (rena funktioner, inga DB-anrop).
 * Kör från apps/web:  pnpm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { coverageLabel, emptyStats, maxContiguousRange, scoreHarvest, type KeyCallStats } from "./harvest";

const stats = (s: Partial<KeyCallStats>): KeyCallStats => ({ ...emptyStats(), ...s });

describe("maxContiguousRange", () => {
  it("slår ihop överlappande och angränsande intervall", () => {
    assert.equal(maxContiguousRange([]), 0);
    assert.equal(maxContiguousRange([[0, 100], [100, 200], [200, 300]]), 300);
    assert.equal(maxContiguousRange([[200, 300], [0, 100], [50, 150]]), 150);
    assert.equal(maxContiguousRange([[0, 20], [0, 20], [500, 600], [600, 650]]), 150);
    assert.equal(maxContiguousRange([[10, 10], [5, 3]]), 0);
  });
});

describe("scoreHarvest", () => {
  it("vanlig app: söker, filtrerar och hämtar populära recept igen", () => {
    const h = scoreHarvest(
      stats({ uniqueRecipes30d: 300, detailHits30d: 4200, uniqueRecipesTotal: 420, listCalls30d: 900, sweepCalls30d: 12, intervals: [[0, 20], [20, 40]] }),
      10_000,
    );
    assert.equal(h.harvest_suspect, false);
    assert.equal(h.harvest_reason, null);
    assert.equal(h.coverage_total, 0.042);
    assert.equal(h.repeat_ratio_30d, 14);
    assert.ok(Math.abs((h.sweep_share_30d ?? 0) - 12 / 900) < 1e-9);
    assert.equal(h.sweep_coverage_30d, 0.004);
  });

  it("flaggar täckning >= 50 % av banken", () => {
    const h = scoreHarvest(stats({ uniqueRecipesTotal: 5000, uniqueRecipes30d: 50, detailHits30d: 500 }), 10_000);
    assert.equal(h.harvest_suspect, true);
    assert.match(h.harvest_reason ?? "", /50 % av banken/);
  });

  it("flaggar många unika recept utan omhämtningar", () => {
    const h = scoreHarvest(stats({ uniqueRecipes30d: 6000, detailHits30d: 6200, uniqueRecipesTotal: 6000 }), 100_000);
    assert.equal(h.harvest_suspect, true);
    assert.match(h.harvest_reason ?? "", /unika recept på 30 d/);
    // Samma volym men med omhämtningar flaggas inte.
    assert.equal(scoreHarvest(stats({ uniqueRecipes30d: 6000, detailHits30d: 30_000, uniqueRecipesTotal: 6000 }), 100_000).harvest_suspect, false);
    // Få unika recept flaggas inte även om de bara hämtats en gång.
    assert.equal(scoreHarvest(stats({ uniqueRecipes30d: 4999, detailHits30d: 4999, uniqueRecipesTotal: 4999 }), 100_000).harvest_suspect, false);
  });

  it("flaggar ofiltrerad bläddring genom >= 50 % av banken", () => {
    const intervals: [number, number][] = Array.from({ length: 60 }, (_, i) => [i * 100, (i + 1) * 100]);
    const h = scoreHarvest(stats({ listCalls30d: 60, sweepCalls30d: 57, intervals }), 10_000);
    assert.equal(h.harvest_suspect, true);
    assert.equal(h.sweep_coverage_30d, 0.6);
    assert.equal(h.sweep_share_30d, 0.95);
    assert.match(h.harvest_reason ?? "", /utan filter/);
    // Spridda sidor (luckor) räknas inte som sammanhängande.
    const gaps: [number, number][] = Array.from({ length: 60 }, (_, i) => [i * 200, i * 200 + 100]);
    assert.equal(scoreHarvest(stats({ intervals: gaps }), 10_000).harvest_suspect, false);
  });

  it("flera skäl slås ihop och tom bank ger ingen flagga", () => {
    const h = scoreHarvest(
      stats({ uniqueRecipesTotal: 6000, uniqueRecipes30d: 6000, detailHits30d: 6000, intervals: [[0, 6000]] }),
      10_000,
    );
    assert.equal(h.harvest_reason?.split(" · ").length, 3);
    assert.equal(scoreHarvest(stats({ uniqueRecipesTotal: 5, intervals: [[0, 5]] }), 0).harvest_suspect, false);
    assert.equal(scoreHarvest(emptyStats(), 10_000).repeat_ratio_30d, null);
  });

  it("coverageLabel", () => {
    assert.equal(coverageLabel({ unique_recipes_total: 312, coverage_total: 0.028 }), "312 · 2,8 %");
  });
});
