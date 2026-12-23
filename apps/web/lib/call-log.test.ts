/**
 * Enhetstester för anropsloggen: vilka anrop som loggas (inga DB-anrop).
 * Kör från apps/web:  pnpm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { callLogRow, logCall } from "./call-log";

const real = { ok: true as const, tier: "indie" as const, keyId: 7, limit: 10_000, used: 1 };
const anon = { ok: true as const, tier: "anonymous" as const, keyId: 99, limit: 50, used: 1 };
const demo = { ok: true as const, tier: "anonymous" as const, keyId: null, limit: 20, used: 1, demo: true };

describe("callLogRow", () => {
  it("loggar riktiga nycklar", () => {
    assert.deepEqual(callLogRow(real, { endpoint: "recipes.list", status: 200, offset: 48, limit: 48, hasFilter: false, resultCount: 48 }), {
      apiKeyId: 7,
      endpoint: "recipes.list",
      status: 200,
      slug: null,
      pageOffset: 48,
      pageLimit: 48,
      hasFilter: false,
      resultCount: 48,
    });
    assert.equal(callLogRow(real, { endpoint: "recipes.detail", status: 410, slug: "x" })?.slug, "x");
    assert.equal(callLogRow(real, { endpoint: "recipes.detail", status: 404, slug: "x" })?.status, 404);
  });

  it("loggar aldrig anonyma anrop, demoläge eller andra statuskoder", () => {
    assert.equal(callLogRow(anon, { endpoint: "recipes.list", status: 200 }), null);
    assert.equal(callLogRow(demo, { endpoint: "recipes.list", status: 200 }), null);
    assert.equal(callLogRow(real, { endpoint: "recipes.list", status: 429 }), null);
    assert.equal(callLogRow(real, { endpoint: "recipes.list", status: 400 }), null);
  });

  it("logCall kastar aldrig utanför en request (after() saknas)", () => {
    assert.doesNotThrow(() => logCall(real, { endpoint: "recipes.detail", status: 200, slug: "a", recipeId: 1 }));
  });
});
