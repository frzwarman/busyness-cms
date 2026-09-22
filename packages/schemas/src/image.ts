import { z } from 'zod';

/**
 * Reference to an image. `assetId` links to the asset library (Milestone 5); `src` is the
 * resolved URL the renderer uses. Focal point is normalized 0..1 and mapped to object-position.
 */
export const imageRefSchema = z.object({
  assetId: z.string().optional(),
  src: z.string().min(1),
  alt: z.string().max(300).default(''),
  decorative: z.boolean().default(false),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  focalX: z.number().min(0).max(1).default(0.5),
  focalY: z.number().min(0).max(1).default(0.5),
  /** Resized variants (width → URL) from the asset pipeline; the renderer builds srcset from these. */
  sources: z
    .array(z.object({ width: z.number().int().positive(), src: z.string().min(1) }))
    .max(6)
    .optional(),
});
export type ImageRef = z.infer<typeof imageRefSchema>;

export function focalToObjectPosition(img: Pick<ImageRef, 'focalX' | 'focalY'>): string {
  return `${Math.round(img.focalX * 100)}% ${Math.round(img.focalY * 100)}%`;
}

/** Storage key of an asset-pipeline URL (absolute, relative, or bare key); null for any other image. */
const ASSET_KEY =
  /(?:^|\/)(sites\/[0-9a-f-]{36}\/assets\/[0-9a-f-]{36}\/[a-z0-9]+\.[a-z0-9]{2,4})$/i;
export function assetKey(src: string): string | null {
  return ASSET_KEY.exec(src)?.[1] ?? null;
}

/**
 * Point an asset URL at this environment's asset base. Documents store the URL of whichever worker took the
 * upload, so the same content must render from local, staging or a CDN domain without rewriting the data.
 * Non-asset sources (demo images, external embeds) pass through untouched.
 */
export function resolveAssetUrl(src: string, base: string): string {
  const key = assetKey(src);
  return key ? `${base.replace(/\/+$/, '')}/${key}` : src;
}

/** Deep copy of any document with every `src` string (ImageRef, srcset sources, posters) resolved against `base`. */
export function resolveAssetUrls<T>(value: T, base: string): T {
  if (Array.isArray(value)) return value.map((v) => resolveAssetUrls(v, base)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>))
      out[k] =
        k === 'src' && typeof v === 'string' ? resolveAssetUrl(v, base) : resolveAssetUrls(v, base);
    return out as T;
  }
  return value;
}
