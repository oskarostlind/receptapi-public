/**
 * Enhetstester för /api/stats-hjälparna (inga DB-/Stripe-anrop).
 * Kör från apps/web:  ../../packages/db/node_modules/.bin/tsx --test lib/stats/stats.test.ts
 * (tsx finns redan som devDependency i @receptapi/db – inga nya beroenden.)
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addDays, emptySeries, fillSeries, startOfStockholmDay, stockholmDay, sumPoints } from "./contract";
import { aggregateBalanceTransactions, buildRevenueBlock, computeMrr, monthlyAmount } from "./revenue-stripe";

const unix = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

describe("Stockholm-dagar", () => {
  it("stockholmDay byter dag vid lokal midnatt, inte UTC", () => {
    assert.equal(stockholmDay(new Date("2026-10-22T22:30:00Z")), "2026-10-23"); // CEST +2
    assert.equal(stockholmDay(new Date("2026-12-31T22:59:59Z")), "2026-12-31"); // CET +1
    assert.equal(stockholmDay(new Date("2026-12-31T23:00:00Z")), "2027-01-01");
  });

  it("startOfStockholmDay hanterar sommartid, vintertid och DST-dagar", () => {
    assert.equal(startOfStockholmDay("2026-07-01").toISOString(), "2026-06-30T22:00:00.000Z");
    assert.equal(startOfStockholmDay("2026-01-15").toISOString(), "2026-01-14T23:00:00.000Z");
    assert.equal(startOfStockholmDay("2026-03-29").toISOString(), "2026-03-28T23:00:00.000Z"); // DST start
    assert.equal(startOfStockholmDay("2026-03-30").toISOString(), "2026-03-29T22:00:00.000Z");
    assert.equal(startOfStockholmDay("2026-10-25").toISOString(), "2026-10-24T22:00:00.000Z"); // DST slut
    assert.equal(startOfStockholmDay("2026-10-26").toISOString(), "2026-10-25T23:00:00.000Z");
  });

  it("addDays över månads- och årsskifte", () => {
    assert.equal(addDays("2026-03-01", -1), "2026-02-28");
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  });

  it("emptySeries ger 31 stigande noll-punkter som slutar idag (Stockholm)", () => {
    const now = new Date("2026-10-22T22:30:00Z"); // 00:30 den 23:e i Stockholm
    const s = emptySeries(now);
    assert.equal(s.length, 31);
    assert.equal(s[0].day, "2026-09-23");
    assert.equal(s[30].day, "2026-10-23");
    assert.ok(s.every((p) => p.value === 0));
    for (let i = 1; i < s.length; i++) assert.equal(s[i].day, addDays(s[i - 1].day, 1));
  });

  it("emptySeries över DST-skiftet har inga dubbletter/hål", () => {
    const s = emptySeries(new Date("2026-11-05T12:00:00Z"));
    assert.equal(new Set(s.map((p) => p.day)).size, 31);
    assert.equal(s[0].day, "2026-10-06");
  });

  it("fillSeries noll-fyller, summerar och ignorerar dagar utanför fönstret", () => {
    const now = new Date("2026-10-23T10:00:00Z");
    const s = fillSeries(
      [
        { day: "2026-10-23", n: "3" },
        { day: "2026-10-01", n: 2 },
        { day: "2026-10-01", n: 1 },
        { day: "2026-09-01", n: 99 },
        { day: null, n: 5 },
      ],
      now,
    );
    assert.equal(s.length, 31);
    assert.equal(s[30].value, 3);
    assert.equal(s.find((p) => p.day === "2026-10-01")?.value, 3);
    assert.equal(sumPoints(s), 6);
  });
});

describe("Stripe-aggregering", () => {
  const txs = [
    { type: "charge", amount: 61250, net: 59200, currency: "sek", created: unix("2026-10-22T22:30:00Z") }, // 23/10 Sthlm
    { type: "payment", amount: 12250, net: 11800, currency: "sek", created: unix("2026-10-23T08:00:00Z") },
    { type: "refund", amount: -12250, net: -12250, currency: "sek", created: unix("2026-10-20T10:00:00Z") },
    { type: "payout", amount: -500000, net: -500000, currency: "sek", created: unix("2026-10-21T10:00:00Z") },
    { type: "stripe_fee", amount: -100, net: -100, currency: "sek", created: unix("2026-10-21T10:00:00Z") },
    { type: "charge", amount: 1000, net: 900, currency: "eur", created: unix("2026-10-21T10:00:00Z") },
  ];

  it("summerar charge/payment/refund per Stockholm-dag och hoppar över payout, fee och annan valuta", () => {
    const { byDay, otherCurrencies } = aggregateBalanceTransactions(txs);
    assert.deepEqual(byDay, {
      "2026-10-23": { gross: 73500, net: 71000 },
      "2026-10-20": { gross: -12250, net: -12250 },
    });
    assert.deepEqual(otherCurrencies, ["eur"]);
  });

  it("buildRevenueBlock: 31 punkter, gross31d = summan av serien, heltal i öre", () => {
    const now = new Date("2026-10-23T12:00:00Z");
    const { byDay } = aggregateBalanceTransactions(txs);
    const r = buildRevenueBlock({ byDay, mrr: 49000, activeSubscriptions: 2 }, now);
    assert.equal(r.currency, "SEK");
    assert.equal(r.gross31d, 61250);
    assert.equal(r.net31d, 58750);
    assert.equal(r.mrr, 49000);
    assert.deepEqual(
      r.series.map((s) => s.key),
      ["revenue_gross", "revenue_net", "revenue_stripe"],
    );
    for (const s of r.series) {
      assert.equal(s.points.length, 31);
      assert.equal(s.unit, "minor");
      assert.ok(s.points.every((p) => Number.isInteger(p.value)));
    }
    assert.equal(sumPoints(r.series[0].points), r.gross31d);
    assert.equal(r.bySource[0].source, "stripe");
    assert.equal(r.bySource[0].hint?.includes("inkl. moms"), true);
  });

  it("buildRevenueBlock(null) ger tomt block utan källor", () => {
    const r = buildRevenueBlock(null, new Date("2026-10-23T12:00:00Z"));
    assert.equal(r.gross31d, 0);
    assert.equal(r.net31d, null);
    assert.equal(r.mrr, null);
    assert.deepEqual(r.bySource, []);
    assert.equal(r.series[0].points.length, 31);
  });
});

describe("MRR", () => {
  const item = (unitAmount: number, interval: "month" | "year" | "week", quantity = 1, intervalCount = 1) => ({
    unitAmount,
    quantity,
    currency: "sek",
    interval,
    intervalCount,
  });

  it("normaliserar år/vecka/kvantitet till månad", () => {
    assert.equal(monthlyAmount(item(49000, "month")), 49000);
    assert.equal(monthlyAmount(item(120000, "year")), 10000);
    assert.equal(monthlyAmount(item(1200, "week")), 5200);
    assert.equal(monthlyAmount(item(1000, "month", 3)), 3000);
    assert.equal(monthlyAmount(item(30000, "month", 1, 3)), 10000);
  });

  it("trialing räknas som aktiv men utan MRR", () => {
    const r = computeMrr([
      { status: "active", items: [item(49000, "month")] },
      { status: "active", items: [item(290000, "month")] },
      { status: "trialing", items: [item(990000, "month")] },
      { status: "canceled", items: [item(49000, "month")] },
    ]);
    assert.equal(r.mrr, 339000);
    assert.equal(r.active, 3);
    assert.deepEqual(r.otherCurrencies, []);
  });
});
