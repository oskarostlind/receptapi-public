import Link from "next/link";
import { imageUrls } from "@/lib/images";
import type { RecipeListItem } from "@/lib/queries";
import { CATEGORY_LABELS, DIFFICULTY_LABELS, formatMinutes, labelFor } from "@/lib/site";

export function RecipeCard({ r }: { r: RecipeListItem }) {
  const img = imageUrls(r);
  return (
    <li className="group border-t border-line py-4">
      <Link href={`/recept/${r.slug}`} className={img ? "flex gap-4 items-start" : "block"}>
        {img ? (
          // Vanlig <img> med bestämd storlek (ingen Next Image-optimering, den kostar per transformation).
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={img.thumbUrl}
            alt={`AI-genererad bild av ${r.title}`}
            title="AI-genererad bild"
            width={88}
            height={88}
            loading="lazy"
            decoding="async"
            className="order-2 h-[88px] w-[88px] shrink-0 rounded-md border border-line object-cover bg-surface-2"
          />
        ) : null}
        <div className="min-w-0 flex-1">
        <h3 className="font-display text-xl leading-snug group-hover:text-accent transition-colors">{r.title}</h3>
        <p className="mt-1 text-sm text-muted line-clamp-2 max-w-prose">{r.description}</p>
        <p className="mt-2 text-xs text-muted flex flex-wrap gap-x-3 gap-y-1">
          <span>{labelFor(CATEGORY_LABELS, r.category)}</span>
          <span>{formatMinutes(r.totalMinutes)}</span>
          <span>{r.servings} port.</span>
          <span>{labelFor(DIFFICULTY_LABELS, r.difficulty)}</span>
        </p>
        </div>
      </Link>
    </li>
  );
}
