/**
 * GET /api/stats — aggregerade tal för Oskars Mission Control (kontrakt v1, lib/stats/contract.ts).
 * Header: authorization: Bearer <STATS_TOKEN>
 * Inga personuppgifter i svaret. Delfel (Stripe, DB) blir `warnings`, aldrig 500.
 */
import { NextResponse } from "next/server";
import { statsAuthorized } from "@/lib/stats/auth";
import { collectStats } from "@/lib/stats/collect";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 15;

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: Request) {
  if (!statsAuthorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  }
  try {
    const body = await collectStats();
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (e) {
    console.error("[stats] oväntat fel", e);
    return NextResponse.json({ error: "internal" }, { status: 500, headers: NO_STORE });
  }
}
