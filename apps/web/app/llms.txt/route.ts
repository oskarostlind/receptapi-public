import { llmsTxt } from "@/lib/llms";
import { recipeCount } from "@/lib/cached-queries";

// Data comes from the tagged data cache (lib/cached-queries.ts) and is invalidated
// by tag when it changes; this is only a safety net for the page itself.
export const revalidate = 86400;

export async function GET() {
  const n = await recipeCount();
  return new Response(llmsTxt(n), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
