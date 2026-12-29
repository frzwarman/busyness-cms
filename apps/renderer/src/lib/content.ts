import {
  type ContentSource,
  createSupabaseContentSource,
  siteSlugSchema,
} from '@siteos/content-sdk';
import { resolveAssetUrls } from '@siteos/schemas';

/** Where this environment serves asset bytes; stored asset URLs are rebased onto it at render time. */
export const ASSET_BASE =
  import.meta.env.PUBLIC_ASSET_BASE_URL ||
  `${import.meta.env.PUBLIC_EDGE_ORIGIN ?? 'http://localhost:8787'}/assets`;

let source: ContentSource | null = null;

/**
 * Published-content source. Publishable key only; the RPCs it calls can never return drafts. Every document
 * comes back with asset URLs resolved for this environment (see resolveAssetUrls).
 */
export function content(): ContentSource {
  if (source) return source;
  const url = import.meta.env.SUPABASE_URL;
  const key = import.meta.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    // The door-only deployment: the preview answers, no site is published here, so every public address is a 404.
    console.warn(
      'No SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY: published sites are off, the preview works.',
    );
    source = {
      getSite: async () => null,
      getPage: async () => null,
      getRedirect: async () => null,
    };
    return source;
  }
  const raw = createSupabaseContentSource(url, key);
  source = {
    getSite: async (slug) => resolveAssetUrls(await raw.getSite(slug), ASSET_BASE),
    getPage: async (slug, path) => resolveAssetUrls(await raw.getPage(slug, path), ASSET_BASE),
    getRedirect: (slug, path) => raw.getRedirect(slug, path),
  };
  return source;
}

/**
 * Which site does this request address? In order: a platform subdomain (validated against
 * PUBLIC_PLATFORM_DOMAIN), then DEFAULT_SITE_SLUG. Path-prefixed routes (/s/:site/…) pass the slug explicitly.
 * Never trusts an arbitrary Host header.
 */
export function siteFromRequest(request: Request): string | null {
  const platform = import.meta.env.PUBLIC_PLATFORM_DOMAIN;
  if (platform) {
    const host = new URL(request.url).hostname;
    if (host.endsWith(`.${platform}`)) {
      const sub = host.slice(0, -(platform.length + 1));
      if (siteSlugSchema.safeParse(sub).success) return sub;
    }
  }
  return import.meta.env.DEFAULT_SITE_SLUG ?? null;
}

// Edge TTL is short so publishes land within a minute even without a purge; the purge hook makes it instant.
export const PUBLISHED_CACHE = 'public, max-age=0, s-maxage=60, stale-while-revalidate=86400';

export function normalizeSlug(param: string | undefined): string {
  const s = `/${param ?? ''}`.replace(/\/+$/, '');
  return s === '' ? '/' : s;
}
