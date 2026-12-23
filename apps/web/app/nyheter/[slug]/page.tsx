import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { SITE_URL, pageSeo } from "@/lib/site";
import { getPost, getPosts } from "@/lib/sitecms";

export const revalidate = 3600;
export const dynamicParams = true;

export async function generateStaticParams() {
  return (await getPosts()).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const post = await getPost((await params).slug);
  if (!post) return { title: "Nyheten hittades inte" };
  const description = post.excerpt ?? undefined;
  return {
    title: post.title,
    description,
    ...pageSeo(`/nyheter/${post.slug}`, {
      type: "article",
      title: post.title,
      description,
      images: post.coverImage ? [{ url: post.coverImage }] : undefined,
    }),
  };
}

const dateFmt = new Intl.DateTimeFormat("sv-SE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Stockholm" });

export default async function NewsPost({ params }: { params: Promise<{ slug: string }> }) {
  const post = await getPost((await params).slug);
  if (!post) notFound();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt ?? undefined,
    image: post.coverImage ?? undefined,
    datePublished: post.publishedAt ?? undefined,
    url: `${SITE_URL}/nyheter/${post.slug}`,
    inLanguage: "sv",
    author: { "@type": "Organization", name: "ReceptAPI", url: SITE_URL },
    publisher: { "@type": "Organization", name: "ReceptAPI", logo: { "@type": "ImageObject", url: `${SITE_URL}/logo-180.png` } },
  };

  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <JsonLd data={jsonLd} />
      <p className="text-sm">
        <Link href="/nyheter" className="text-accent underline underline-offset-4">Alla nyheter</Link>
      </p>
      <h1 className="mt-4 text-4xl sm:text-5xl">{post.title}</h1>
      {post.publishedAt ? (
        <time dateTime={post.publishedAt} className="mt-3 block text-sm text-muted">{dateFmt.format(new Date(post.publishedAt))}</time>
      ) : null}
      {post.coverImage ? (
        <img
          src={post.coverImage}
          alt={post.coverImageAlt ?? ""}
          className="mt-8 rounded-md border border-line w-full h-auto"
        />
      ) : null}
      <div className="cms-text mt-8 text-lg leading-relaxed" dangerouslySetInnerHTML={{ __html: post.bodyHtml }} />
    </article>
  );
}
