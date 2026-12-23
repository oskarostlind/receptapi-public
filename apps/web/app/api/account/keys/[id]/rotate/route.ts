/**
 * POST /api/account/keys/:id/rotate  (signed in)
 * Replaces the key with a new one and returns the plaintext once. The old
 * key stops working immediately. For a paid key that was never fetched
 * after checkout, this simply issues the key.
 */
import { and, eq, ne } from "drizzle-orm";
import { apiKeys, getDb, hasDatabase } from "@receptapi/db";
import { NextResponse } from "next/server";
import { generateApiKey } from "@/lib/api";
import { currentEmail } from "@/lib/auth";
import { clientIp, rateLimited } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const email = await currentEmail();
  if (!email) return NextResponse.json({ error: "Logga in först." }, { status: 401 });
  if (!hasDatabase()) return NextResponse.json({ error: "Databasen är inte konfigurerad." }, { status: 503 });
  if (rateLimited(`rotate:${email}:${clientIp(req)}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "För många nya nycklar på kort tid. Vänta en stund." }, { status: 429 });
  }

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Okänd nyckel." }, { status: 404 });

  const { plaintext, hash, prefix } = generateApiKey();
  const [row] = await getDb()
    .update(apiKeys)
    .set({ keyHash: hash, keyPrefix: prefix, claimedAt: new Date() })
    .where(and(eq(apiKeys.id, id), eq(apiKeys.ownerEmail, email), ne(apiKeys.keyPrefix, "anon")))
    .returning({ id: apiKeys.id, plan: apiKeys.plan });
  if (!row) return NextResponse.json({ error: "Okänd nyckel." }, { status: 404 });

  return NextResponse.json({ data: { key: plaintext, prefix, plan: row.plan } });
}
