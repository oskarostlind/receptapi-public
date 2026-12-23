import type { MetadataRoute } from "next";
import { listIngredientSlugs, listRecipeSlugs } from "@/lib/cached-queries";
import { SITE_URL } from "@/lib/site";
import { getPosts } from "@/lib/sitecms";

// Slugs come from the data cache in chunks of 5000 (each ~0.4 MB JSON, under the
// 2 MB item limit), tag "recipes"/"ingredients", 24 h safety net.
export const revalidate = 86400;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPages: MetadataRoute.Sitemap = ["", "/recept", "/ingredienser", "/priser", "/docs", "/recept-api", "/nyheter", "/villkor", "/integritet"].map((p) => ({
    url: `${SITE_URL}${p}`,
    changeFrequency: p === "" ? "weekly" : "daily",
    priority: p === "" ? 1 : 0.8,
  }));
  const [recipeRows, ingredientSlugs, posts] = await Promise.all([
    listRecipeSlugs(20000),
    listIngredientSlugs(),
    getPosts(),
  ]);
  return [
    ...staticPages,
    ...posts.map((p) => ({
      url: `${SITE_URL}/nyheter/${p.slug}`,
      lastModified: p.publishedAt ? new Date(p.publishedAt) : undefined,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...recipeRows.map((r) => ({
      url: `${SITE_URL}/recept/${r.slug}`,
      lastModified: r.updatedAt,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    ...ingredientSlugs.map((s) => ({
      url: `${SITE_URL}/ingredienser/${s}`,
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),
  ];
}
