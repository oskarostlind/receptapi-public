/**
 * Shared auth for /api/admin/* routes.
 * Header: authorization: Bearer <ADMIN_TOKEN>  (or x-admin-token: <ADMIN_TOKEN>)
 */
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

export function adminAuthorized(req: Request): boolean {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return false;
  const header = req.headers.get("authorization") ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice(7) : req.headers.get("x-admin-token") ?? "";
  if (provided.length !== token.length) return false;
  return timingSafeEqual(Buffer.from(provided), Buffer.from(token));
}

export function unauthorized() {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

export function noDatabase() {
  return NextResponse.json({ error: "DATABASE_URL saknas" }, { status: 503 });
}

/**
 * Admin access to /konto/admin: signed in on /konto with one of these addresses.
 * ADMIN_EMAILS = comma-separated list.
 */
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email) && adminEmails().includes(email!.trim().toLowerCase());
}
