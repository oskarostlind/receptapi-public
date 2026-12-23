/**
 * Enhetstester för signerade bildadresser (inga DB-anrop).
 * Kör från apps/web:  ../../packages/db/node_modules/.bin/tsx --test lib/image-sign.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { variantsForPlan } from "./image-access";
import { WINDOW_SECONDS, expiryFor, signImage, verifyImage } from "./image-sign";
import { serializeImage } from "./images";

const SECRET = "test-secret-test-secret-1234567890";
const NOW = Date.parse("2026-12-04T12:00:00Z");
const row = { slug: "kladdkaka", imageKey: "recipes/kladdkaka.webp", imageWidth: 1024, imageHeight: 768, imageCreatedAt: new Date(NOW), imageThumbKey: null } as never;

function sp(url: string) {
  return new URL(url).searchParams;
}
function withSecret<T>(v: string | undefined, fn: () => T): T {
  const old = process.env.IMAGE_SIGNING_SECRET;
  if (v === undefined) delete process.env.IMAGE_SIGNING_SECRET;
  else process.env.IMAGE_SIGNING_SECRET = v;
  try {
    return fn();
  } finally {
    if (old === undefined) delete process.env.IMAGE_SIGNING_SECRET;
    else process.env.IMAGE_SIGNING_SECRET = old;
  }
}

describe("signering", () => {
  it("giltig adress verifieras", () => {
    const e = expiryFor(NOW);
    const sig = signImage("kladdkaka.webp", 7, e, SECRET)!;
    const r = verifyImage("kladdkaka.webp", new URLSearchParams({ k: "7", e: String(e), sig, v: "x" }), NOW, SECRET);
    assert.deepEqual(r, { ok: true, k: 7, e });
  });
  it("manipulerad signatur, fil, nyckel eller utgång avvisas", () => {
    const e = expiryFor(NOW);
    const sig = signImage("kladdkaka.webp", 7, e, SECRET)!;
    const bad = (sig[0] === "A" ? "B" : "A") + sig.slice(1);
    const q = (o: Record<string, string>) => new URLSearchParams({ k: "7", e: String(e), sig, ...o });
    assert.equal(verifyImage("kladdkaka.webp", q({ sig: bad }), NOW, SECRET).ok, false);
    assert.equal(verifyImage("annat.webp", q({}), NOW, SECRET).ok, false);
    assert.equal(verifyImage("kladdkaka-thumb.webp", q({}), NOW, SECRET).ok, false); // variant byts
    assert.equal(verifyImage("kladdkaka.webp", q({ k: "8" }), NOW, SECRET).ok, false);
    assert.equal(verifyImage("kladdkaka.webp", q({ e: String(e + 1) }), NOW, SECRET).ok, false);
    assert.equal(verifyImage("kladdkaka.webp", q({ sig: "kort" }), NOW, SECRET).ok, false);
    assert.equal(verifyImage("kladdkaka.webp", new URLSearchParams({ k: "7", e: String(e) }), NOW, SECRET).ok, false);
  });
  it("utgången adress avvisas, v påverkar inte", () => {
    const e = expiryFor(NOW);
    const sig = signImage("kladdkaka.webp", 7, e, SECRET)!;
    const p = new URLSearchParams({ k: "7", e: String(e), sig, v: "vad-som-helst" });
    const r = verifyImage("kladdkaka.webp", p, (e + 1) * 1000, SECRET);
    assert.deepEqual(r, { ok: false, reason: "expired" });
    assert.equal(verifyImage("kladdkaka.webp", p, NOW, SECRET).ok, true);
  });
  it("fasta fönster: samma adress inom fönstret, giltighet 30-60 dagar", () => {
    const w = WINDOW_SECONDS * 1000;
    const start = Math.floor(NOW / w) * w;
    const e1 = expiryFor(start + 1000);
    assert.equal(expiryFor(start + w - 1000), e1);
    assert.notEqual(expiryFor(start + w + 1000), e1);
    for (const t of [start, start + 5 * 86400e3, start + w - 1]) {
      const days = (expiryFor(t) * 1000 - t) / 86400e3;
      assert.ok(days >= 30 && days <= 60, String(days));
    }
  });
  it("saknad hemlighet: ingen signering, alla sig-anrop avvisas, image blir null", () => {
    assert.equal(signImage("a.webp", 1, 99, null), null);
    assert.deepEqual(verifyImage("a.webp", new URLSearchParams({ k: "1", e: "99999999999", sig: "A".repeat(22) }), NOW, null), { ok: false, reason: "no_secret" });
    withSecret(undefined, () => {
      assert.equal(serializeImage(row, { keyId: 1, variants: ["full", "thumb"] }, NOW), null);
    });
  });
});

describe("plannivåer i image-objektet", () => {
  const run = (access: Parameters<typeof serializeImage>[1]) => withSecret(SECRET, () => serializeImage(row, access, NOW));
  it("anonym (access null): null", () => assert.equal(run(null), null));
  it("saknad bild: null", () => withSecret(SECRET, () => assert.equal(serializeImage({ ...(row as object), imageKey: null } as never, { keyId: 1, variants: ["thumb"] }, NOW), null)));
  it("gratis: bara thumb_url, url null, mått från stora bilden", () => {
    const img = run({ keyId: 5, variants: variantsForPlan("free") })!;
    assert.equal(img.url, null);
    assert.ok(img.thumb_url);
    assert.equal(img.width, 1024);
    assert.equal(img.height, 768);
    assert.equal(img.ai_generated, true);
    assert.ok(img.notice);
    assert.equal(img.expires_at, new Date(expiryFor(NOW) * 1000).toISOString());
    const p = sp(img.thumb_url!);
    assert.equal(p.get("k"), "5");
    assert.equal(verifyImage("kladdkaka-thumb.webp", p, NOW, SECRET).ok, true);
    assert.equal(verifyImage("kladdkaka.webp", p, NOW, SECRET).ok, false); // signaturen gäller bara miniatyren
  });
  it("betalplaner: båda signerade, deterministiska", () => {
    for (const plan of ["indie", "pro", "business"]) {
      const a = run({ keyId: 9, variants: variantsForPlan(plan) })!;
      const b = run({ keyId: 9, variants: variantsForPlan(plan) })!;
      assert.deepEqual(a, b);
      assert.equal(verifyImage("kladdkaka.webp", sp(a.url!), NOW, SECRET).ok, true);
      assert.equal(verifyImage("kladdkaka-thumb.webp", sp(a.thumb_url!), NOW, SECRET).ok, true);
    }
  });
  it("planregler för rutten: gratis/okänd får bara thumb", () => {
    assert.deepEqual(variantsForPlan("free"), ["thumb"]);
    assert.deepEqual(variantsForPlan("okand"), ["thumb"]);
    assert.deepEqual(variantsForPlan("pro"), ["full", "thumb"]);
  });
});
