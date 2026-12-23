// sitecms-klient. Allt hämtas med cache-taggen "sitecms", som töms av
// app/api/sitecms/revalidate/route.ts när innehåll sparas i panelen.
//
// Sajten får aldrig gå sönder om sitecms är nere eller nycklarna saknas:
// varje läsning faller tillbaka på default-värdet i sitecms.config.json,
// som är samma texter som låg hårdkodade innan integrationen.
import config from "@/sitecms.config.json";
import { ANON_DAILY_LIMIT } from "@/lib/site";

const API_URL = (process.env.CMS_API_URL ?? "https://sitecms.se").replace(/\/+$/, "");
const SITE = process.env.CMS_SITE ?? "receptapi";
// Nyckeln ligger i Vercel som "sitecms_api"; CMS_API_KEY (sitecms standardnamn) fungerar också.
const API_KEY = process.env.CMS_API_KEY ?? process.env.sitecms_api;
const TAGS = ["sitecms"];

export type Block = {
  key: string;
  type: "text" | "richtext" | "image";
  value: string | null;
  alt: string | null;
  html: string | null;
};

export type Seo = { pageSlug: string; title: string | null; description: string | null; ogImage: string | null };

export type Content = {
  site: { name: string; domain: string | null };
  pages: { slug: string; title: string; blocks: Block[] }[];
  services: { title: string; description: string | null; price: string | null }[];
  seo: Seo[];
};

export type PostSummary = {
  slug: string;
  title: string;
  excerpt: string | null;
  coverImage: string | null;
  coverImageAlt: string | null;
  publishedAt: string | null;
};

export type Post = PostSummary & { body: string | null; bodyHtml: string };

export const cmsConfigured = Boolean(API_KEY);

async function request<T>(path: string): Promise<T | null> {
  if (!API_KEY) return null;
  try {
    const res = await fetch(`${API_URL}/api/v1/sites/${encodeURIComponent(SITE)}${path}`, {
      headers: { "x-api-key": API_KEY },
      // revalidate är ett skyddsnät om webhooken missas; normalt töms taggen direkt.
      next: { tags: TAGS, revalidate: 3600 },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      console.error(`sitecms: HTTP ${res.status} för ${path}`);
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    console.error(`sitecms: ${path} misslyckades`, err);
    return null;
  }
}

/** Hela sajtens innehåll, eller null om sitecms inte är konfigurerat/nåbart. */
export async function getContent(): Promise<Content | null> {
  return request<Content>("/content");
}

export async function getPosts(): Promise<PostSummary[]> {
  return (await request<{ posts: PostSummary[] }>("/posts"))?.posts ?? [];
}

export async function getPost(slug: string): Promise<Post | null> {
  return (await request<{ post: Post }>(`/posts/${encodeURIComponent(slug)}`))?.post ?? null;
}

// ---------------------------------------------------------------- helpers

type ConfigBlock = { key: string; type: string; default?: string };
const defaults = new Map<string, string>();
for (const page of config.pages) {
  for (const b of page.blocks as ConfigBlock[]) defaults.set(`${page.slug}/${b.key}`, b.default ?? "");
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Ersätter {antal}, {gratisgrans} och egna variabler. */
export function fill(value: string, vars: Record<string, string | number> = {}): string {
  const all: Record<string, string | number> = { gratisgrans: ANON_DAILY_LIMIT, ...vars };
  return value.replace(/\{(\w+)\}/g, (m, name: string) => (name in all ? String(all[name]) : m));
}

function find(content: Content | null, page: string, key: string): Block | undefined {
  return content?.pages.find((p) => p.slug === page)?.blocks.find((b) => b.key === key);
}

/** Textvärdet för ett fält; tomt eller saknat fält ger default från sitecms.config.json. */
export function text(content: Content | null, page: string, key: string, vars?: Record<string, string | number>): string {
  const value = find(content, page, key)?.value?.trim() || defaults.get(`${page}/${key}`) || "";
  return fill(value, vars);
}

/**
 * Minimal markdown → HTML för default-värden (stycken, `kod`, [länk](url), **fet**).
 * Innehåll från sitecms kommer redan renderat.
 */
function renderDefault(md: string): string {
  return md
    .split(/\n{2,}/)
    .map((para) => {
      const html = escapeHtml(para.trim())
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');
      return `<p>${html}</p>`;
    })
    .join("");
}

/** HTML för ett richtext-fält (från sitecms, annars default). */
export function richtext(content: Content | null, page: string, key: string, vars?: Record<string, string | number>): string {
  const block = find(content, page, key);
  if (block?.value?.trim() && block.html) return fill(block.html, vars);
  return fill(renderDefault(defaults.get(`${page}/${key}`) ?? ""), vars);
}

/** SEO-överskrivning för en sida, bara de fält som är ifyllda i panelen. */
export function seoOverride(content: Content | null, page: string): { title?: string; description?: string; ogImage?: string } {
  const s = content?.seo.find((x) => x.pageSlug === page);
  return {
    ...(s?.title?.trim() ? { title: s.title.trim() } : {}),
    ...(s?.description?.trim() ? { description: s.description.trim() } : {}),
    ...(s?.ogImage?.trim() ? { ogImage: s.ogImage.trim() } : {}),
  };
}
