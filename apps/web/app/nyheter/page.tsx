import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { pageSeo } from "@/lib/site";
import { getContent, getPosts, seoOverride, text } from "@/lib/sitecms";

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const cms = await getContent();
  const seo = seoOverride(cms, "nyheter");
  const description = seo.description ?? text(cms, "nyheter", "intro");
  return {
    title: seo.title ? { absolute: seo.title } : text(cms, "nyheter", "title"),
    description,
    ...pageSeo("/nyheter", { title: seo.title, description, images: seo.ogImage ? [{ url: seo.ogImage }] : undefined }),
  };
}

const dateFmt = new Intl.DateTimeFormat("sv-SE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Stockholm" });

export default async function NewsPage() {
  const [cms, posts] = await Promise.all([getContent(), getPosts()]);
  const c = (key: string) => text(cms, "nyheter", key);

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <h1 className="text-4xl sm:text-5xl">{c("title")}</h1>
      <p className="mt-4 text-muted max-w-prose">{c("intro")}</p>

      {posts.length === 0 ? (
        <EmptyState title={c("empty")} />
      ) : (
        <ul className="mt-10">
          {posts.map((p) => (
            <li key={p.slug} className="border-t border-line py-6 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-start">
              <div>
                {p.publishedAt ? (
                  <time dateTime={p.publishedAt} className="text-xs text-muted">{dateFmt.format(new Date(p.publishedAt))}</time>
                ) : null}
                <h2 className="mt-1 text-2xl">
                  <Link href={`/nyheter/${p.slug}`} className="hover:text-accent">{p.title}</Link>
                </h2>
                {p.excerpt ? <p className="mt-2 text-muted">{p.excerpt}</p> : null}
              </div>
              {p.coverImage ? (
                <img
                  src={p.coverImage}
                  alt={p.coverImageAlt ?? ""}
                  width={200}
                  height={120}
                  loading="lazy"
                  className="rounded-md border border-line object-cover w-full sm:w-[200px] aspect-[5/3]"
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
