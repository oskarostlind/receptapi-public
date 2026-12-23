import { buildOpenApi } from "@/lib/openapi";
import { NextResponse } from "next/server";

export const revalidate = 3600;

export function GET() {
  return NextResponse.json(buildOpenApi(), {
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" },
  });
}
