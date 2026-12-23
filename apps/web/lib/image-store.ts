/**
 * Bildlagring. Allt S3-specifikt finns i den här filen, så att lagringen kan
 * bytas utan att resten av koden ändras.
 *
 * Env: IMAGE_S3_ENDPOINT, IMAGE_S3_REGION, IMAGE_S3_BUCKET,
 *      IMAGE_S3_ACCESS_KEY_ID, IMAGE_S3_SECRET_ACCESS_KEY.
 * Saknas något av dem är isConfigured() false och inget kraschar.
 */
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export interface ImageStore {
  isConfigured(): boolean;
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** null om objektet inte finns. */
  get(key: string): Promise<{ bytes: Uint8Array; contentType: string } | null>;
  delete(key: string): Promise<void>;
}

function env() {
  const e = process.env;
  const endpoint = e.IMAGE_S3_ENDPOINT?.trim();
  const region = e.IMAGE_S3_REGION?.trim();
  const bucket = e.IMAGE_S3_BUCKET?.trim();
  const accessKeyId = e.IMAGE_S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = e.IMAGE_S3_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) return null;
  return { endpoint, region, bucket, accessKeyId, secretAccessKey };
}

let cached: { client: S3Client; bucket: string } | null = null;

function s3() {
  const c = env();
  if (!c) return null;
  if (!cached) {
    cached = {
      bucket: c.bucket,
      client: new S3Client({
        endpoint: c.endpoint,
        region: c.region,
        forcePathStyle: true,
        // Neon Object Storage kräver att checksummor bara beräknas när de krävs.
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
        credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
      }),
    };
  }
  return cached;
}

function notConfigured(): never {
  throw new Error("Bildlagringen är inte konfigurerad (IMAGE_S3_* saknas).");
}

export const imageStore: ImageStore = {
  isConfigured: () => env() !== null,

  async put(key, bytes, contentType) {
    const s = s3() ?? notConfigured();
    await s.client.send(new PutObjectCommand({ Bucket: s.bucket, Key: key, Body: bytes, ContentType: contentType }));
  },

  async get(key) {
    const s = s3() ?? notConfigured();
    try {
      const res = await s.client.send(new GetObjectCommand({ Bucket: s.bucket, Key: key }));
      if (!res.Body) return null;
      return { bytes: await res.Body.transformToByteArray(), contentType: res.ContentType || "application/octet-stream" };
    } catch (e) {
      const name = (e as { name?: string }).name;
      if (name === "NoSuchKey" || name === "NotFound") return null;
      throw e;
    }
  },

  async delete(key) {
    const s = s3() ?? notConfigured();
    await s.client.send(new DeleteObjectCommand({ Bucket: s.bucket, Key: key }));
  },
};

export const imageKeyFor = (slug: string) => `recipes/${slug}.webp`;
export const thumbKeyFor = (slug: string) => `recipes/${slug}-thumb.webp`;
