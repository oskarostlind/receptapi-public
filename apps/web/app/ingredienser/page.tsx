import type { Metadata } from "next";
import { pageSeo } from "@/lib/site";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { popularIngredients } from "@/lib/cached-queries";

// Data comes from the tagged data cache (lib/cached-queries.ts) and is invalidated
// by tag when it changes; this is only a safety net for the page itself.
export const revalidate = 86400;

export const metadata: Metadata = {
  title: "Ingredienser",
  description: "Ingredienser i ReceptAPI med kategori, allergener och recept som använder dem.",
  ...pageSeo("/ingredienser"),
};

export default async function IngredientsIndex() {
  const rows = await popularIngredients(200);
  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <h1 className="text-4xl sm:text-5xl">Ingredienser</h1>
      <p className="mt-2 text-muted max-w-prose">De vanligaste ingredienserna i receptbanken, med antal recept.</p>
      {rows.length === 0 ? (
        <EmptyState title="Inga ingredienser ännu" />
      ) : (
        <ul className="mt-8 columns-2 sm:columns-3 lg:columns-4 gap-8 text-[15px]">
          {rows.map((i) => (
            <li key={i.slug} className="py-1 break-inside-avoid">
              <Link href={`/ingredienser/${i.slug}`} className="hover:text-accent">{i.nameSv}</Link>{" "}
              <span className="text-muted text-xs">{i.count}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
