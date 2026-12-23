/** Bild-URL:er och API-objektet `image` (additivt fält i API v1). */
import type { ImageAccess } from "./image-access";
import { expiryFor, signImage, signingSecret } from "./image-sign";
import { SITE_URL } from "./site";

export const IMAGE_NOTICE = "AI-genererad bild. Den färdiga rätten kan se annorlunda ut.";

type ImageFields = {
  slug: string;
  imageKey: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  imageCreatedAt: Date | null;
};

/** Kort cache-bryt-parameter: ändras när bilden byts ut. */
function version(d: Date | null): string {
  return d ? Math.floor(d.getTime() / 1000).toString(36) : "0";
}

export function imageUrls(r: ImageFields): { url: string; thumbUrl: string } | null {
  if (!r.imageKey) return null;
  const v = version(r.imageCreatedAt);
  return {
    url: `${SITE_URL}/bilder/${r.slug}.webp?v=${v}`,
    thumbUrl: `${SITE_URL}/bilder/${r.slug}-thumb.webp?v=${v}`,
  };
}

/**
 * API-objektet `image`. Adresserna är signerade och personliga för nyckeln (se image-sign.ts).
 * null om receptet saknar bild, om anropet saknar giltig nyckel (access = null) eller om
 * signering inte är konfigurerad. Gratisnyckel: bara thumb_url (url = null).
 */
export function serializeImage(r: ImageFields, access: ImageAccess | null = null, nowMs: number = Date.now()) {
  if (!r.imageKey || !access) return null;
  const secret = signingSecret();
  if (!secret) return null;
  const e = expiryFor(nowMs);
  const v = version(r.imageCreatedAt);
  const sign = (fil: string) => {
    const sig = signImage(fil, access.keyId, e, secret);
    return sig ? `${SITE_URL}/bilder/${fil}?k=${access.keyId}&e=${e}&sig=${sig}&v=${v}` : null;
  };
  return {
    url: access.variants.includes("full") ? sign(`${r.slug}.webp`) : null,
    thumb_url: access.variants.includes("thumb") ? sign(`${r.slug}-thumb.webp`) : null,
    width: r.imageWidth,
    height: r.imageHeight,
    ai_generated: true,
    notice: IMAGE_NOTICE,
    expires_at: new Date(e * 1000).toISOString(),
  };
}
