import { createSupabaseClient } from '@siteos/db';
import { DEMO_KEY as KEY } from '@/lib/mode';

/**
 * The open demo's backend: the PostgREST + GoTrue calls the Studio sends, answered in this browser.
 * Handed to supabase-js as its `fetch`, so the whole Studio runs its real code paths with no server and no account.
 * ponytail: only the query shapes in packages/db/src/repo.ts; not a PostgREST. Add an operator here when repo.ts gains one.
 */
// biome-ignore lint/suspicious/noExplicitAny: rows of twelve tables, read by code that knows its own columns
type Row = Record<string, any>;
type Db = Record<string, Row[]>;

const USER_ID = '33333333-3333-4333-8333-333333333333';
const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();

let db: Db = load();
function load(): Db {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
}
// A second tab (the published page, say) writes to the same store: take its state before answering again.
window.addEventListener('storage', (e) => {
  if (e.key === KEY) db = load();
});
/** Kept in this browser, so a reload and a second tab see it. A full quota keeps the demo in memory. */
function persist() {
  const origin = db.origin?.[0];
  if (origin) origin.edited = true; // set after seeding, so only the visitor's own changes get here
  save();
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {}
}
export function resetDemo() {
  db = {};
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
const t = (name: string): Row[] => {
  db[name] ??= [];
  return db[name] as Row[];
};
const find = (name: string, id: unknown, key = 'id') => t(name).find((r) => r[key] === id);
const audit = (
  site_id: string | null,
  action: string,
  entity_type: string,
  entity_id: string,
  metadata: Row = {},
) =>
  t('audit_logs').push({
    id: t('audit_logs').length + 1,
    site_id,
    actor: USER_ID,
    action,
    entity_type,
    entity_id,
    metadata,
    created_at: now(),
  });

class RpcError extends Error {
  constructor(
    message: string,
    public details = '',
  ) {
    super(message);
  }
}
const expectRevision = (row: Row | undefined, expected: number) => {
  // Gone because another tab started a new site: the same answer as a changed page, so the editor offers to reload.
  if (!row) throw new RpcError('revision_conflict');
  if (row.revision !== expected) throw new RpcError('revision_conflict', String(row.revision));
  return row;
};
const assetIds = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.flatMap(assetIds)
    : v && typeof v === 'object'
      ? Object.entries(v).flatMap(([k, x]) =>
          k === 'assetId' && typeof x === 'string' ? [x] : assetIds(x),
        )
      : [];
function refreshUsages(page_id: string, kind: string, doc: Row) {
  const site_id = find('pages', page_id)?.site_id;
  db.asset_usages = t('asset_usages').filter((u) => u.page_id !== page_id || u.kind !== kind);
  for (const s of doc.sections ?? [])
    for (const asset_id of new Set(assetIds(s.props)))
      if (find('assets', asset_id))
        t('asset_usages').push({ asset_id, site_id, page_id, section_id: s.id, kind });
}
/** Draft sections matching `hit`, in the shape the *_refs functions return. */
const refs = (hit: (s: Row, d: Row) => boolean) =>
  t('page_drafts').flatMap((d) =>
    d.document.sections
      .filter((s: Row) => hit(s, d))
      .map((s: Row) => ({
        page_id: d.page_id,
        page_title: find('pages', d.page_id)?.title,
        section_id: s.id,
      })),
  );

const rpc: Record<string, (p: Row) => unknown> = {
  create_site(p) {
    const id = uuid();
    t('sites').push({
      id,
      name: p.p_name,
      slug: p.p_slug,
      theme: p.p_theme,
      business_type: p.p_business_type,
      settings: {},
      created_at: now(),
    });
    audit(id, 'site.created', 'site', id, { name: p.p_name });
    return id;
  },
  update_site_theme(p) {
    Object.assign(find('sites', p.p_site) as Row, { theme: p.p_theme });
    audit(p.p_site, 'theme.changed', 'site', p.p_site);
  },
  update_site_settings(p) {
    Object.assign(find('sites', p.p_site) as Row, { settings: p.p_settings });
    audit(p.p_site, 'settings.changed', 'site', p.p_site);
  },
  delete_site(p) {
    const pages = t('pages')
      .filter((x) => x.site_id === p.p_site)
      .map((x) => x.id);
    db.sites = t('sites').filter((s) => s.id !== p.p_site);
    for (const k of Object.keys(db))
      db[k] = t(k).filter((r) => r.site_id !== p.p_site && !pages.includes(r.page_id));
    return [];
  },
  create_page(p) {
    const id = uuid();
    const mine = t('pages').filter((x) => x.site_id === p.p_site);
    t('pages').push({
      id,
      site_id: p.p_site,
      slug: p.p_slug,
      title: p.p_title,
      sort_order: mine.length,
      published_version_id: null,
      published_at: null,
      created_at: now(),
    });
    t('page_drafts').push({
      page_id: id,
      site_id: p.p_site,
      document: { ...p.p_document, id },
      revision: 1,
      updated_at: now(),
    });
    audit(p.p_site, 'page.created', 'page', id, { slug: p.p_slug, title: p.p_title });
    return id;
  },
  save_page_draft(p) {
    const d = expectRevision(find('page_drafts', p.p_page, 'page_id'), p.p_expected_revision);
    Object.assign(d, { document: p.p_document, revision: d.revision + 1, updated_at: now() });
    Object.assign(find('pages', p.p_page) as Row, {
      slug: p.p_document.slug,
      title: p.p_document.title,
    });
    refreshUsages(p.p_page, 'draft', p.p_document);
    return d.revision;
  },
  unpublish_page(p) {
    Object.assign(find('pages', p.p_page) as Row, {
      published_version_id: null,
      published_at: null,
    });
  },
  delete_page(p) {
    const page = find('pages', p.p_page);
    for (const k of ['page_drafts', 'page_versions', 'asset_usages'])
      db[k] = t(k).filter((r) => r.page_id !== p.p_page);
    db.pages = t('pages').filter((r) => r.id !== p.p_page);
    if (page) audit(page.site_id, 'page.deleted', 'page', p.p_page, { slug: page.slug });
  },
  publish_page(p) {
    const page = find('pages', p.p_page) as Row;
    const number =
      Math.max(
        0,
        ...t('page_versions')
          .filter((v) => v.page_id === p.p_page)
          .map((v) => v.number),
      ) + 1;
    const document = p.p_document ?? find('page_drafts', p.p_page, 'page_id')?.document;
    const v = {
      id: uuid(),
      page_id: p.p_page,
      site_id: page.site_id,
      number,
      document,
      note: p.p_note ?? null,
      source: 'publish',
      created_at: now(),
      created_by: USER_ID,
    };
    t('page_versions').push(v);
    Object.assign(page, { published_version_id: v.id, published_at: now() });
    refreshUsages(p.p_page, 'published', document);
    audit(page.site_id, 'page.published', 'page', p.p_page, {
      version: number,
      note: p.p_note ?? null,
    });
    return [{ version_id: v.id, number }];
  },
  restore_version(p) {
    const v = find('page_versions', p.p_version) as Row;
    const d = find('page_drafts', v.page_id, 'page_id') as Row;
    Object.assign(d, { document: v.document, revision: d.revision + 1, updated_at: now() });
    audit(v.site_id, 'page.restored', 'page', v.page_id, { from_version: v.number });
    return d.revision;
  },
  save_global(p) {
    const g = expectRevision(find('globals', p.p_id), p.p_expected_revision);
    Object.assign(g, {
      section: p.p_section,
      name: p.p_name ?? g.name,
      revision: g.revision + 1,
      updated_at: now(),
    });
    return g.revision;
  },
  update_asset(p) {
    Object.assign(find('assets', p.p_id) as Row, {
      alt: p.p_alt,
      decorative: p.p_decorative,
      caption: p.p_caption,
      tags: p.p_tags,
      focal_x: p.p_focal_x,
      focal_y: p.p_focal_y,
    });
  },
  delete_asset(p) {
    const used = t('asset_usages').filter((u) => u.asset_id === p.p_id).length;
    if (used && !p.p_force) throw new RpcError('asset_in_use', String(used));
    db.assets = t('assets').filter((a) => a.id !== p.p_id);
    db.asset_usages = t('asset_usages').filter((u) => u.asset_id !== p.p_id);
    return [];
  },
  page_refs: (p) =>
    refs(
      (s, d) =>
        d.page_id !== p.p_page && JSON.stringify(s.props).includes(`"pageId":"${p.p_page}"`),
    ),
  global_refs: (p) => refs((s) => s.globalId === p.p_global),
  content_entry_refs: (p) => refs((s) => Boolean(s.props.source?.ids?.includes(p.p_entry))),
};

const ops: Record<string, (x: Row[string], v: string) => boolean> = {
  eq: (x, v) => String(x) === v,
  gte: (x, v) => x >= v,
};
const reserved = new Set(['select', 'order', 'limit', 'columns']);
function where(rows: Row[], q: URLSearchParams) {
  for (const [col, raw] of q) {
    if (reserved.has(col)) continue;
    const dot = raw.indexOf('.');
    const op = ops[raw.slice(0, dot)];
    if (!op) throw new RpcError(`demo: unknown filter ${col}=${raw}`);
    rows = rows.filter((r) => op(r[col], raw.slice(dot + 1)));
  }
  return rows;
}
function sorted(rows: Row[], order: string | null) {
  const keys = (order ?? '')
    .split(',')
    .filter(Boolean)
    .map((s) => s.split('.'));
  return [...rows].sort((a, b) => {
    for (const [c = '', dir] of keys)
      if (a[c] !== b[c]) return (a[c] < b[c] ? -1 : 1) * (dir === 'desc' ? -1 : 1);
    return 0;
  });
}
const embed = (table: string, r: Row): Row =>
  table === 'sites'
    ? { ...r, site_members: [{ role: 'owner', user_id: USER_ID }] }
    : table === 'asset_usages'
      ? { ...r, pages: find('pages', r.page_id) }
      : r;

const json = (body: unknown, status = 200) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const fail = (message: string, details = '', status = 400) =>
  json({ code: 'P0001', message, details, hint: null }, status);

/** Which business and style the visitor came in with. */
export const demoOrigin = () => t('origin')[0]?.id as string | undefined;
export const setDemoOrigin = (id: string) => {
  db.origin = [{ id }];
  save();
};
/** Whether the visitor changed anything since the site was made. */
export const demoEdited = () => Boolean(t('origin')[0]?.edited);

/** Answers one supabase-js request. Rows are cloned by JSON on the way out, like a real response. */
export async function demoFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const method = init?.method ?? 'GET';
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
  const headers = new Headers(init?.headers);
  if (url.pathname.startsWith('/auth/v1/'))
    return url.pathname.endsWith('/logout')
      ? new Response(null, { status: 204 })
      : fail('demo: no accounts here');
  const m = url.pathname.match(/^\/rest\/v1\/(rpc\/)?(\w+)$/);
  if (!m) return fail(`demo: ${url.pathname}`, '', 404);
  try {
    if (m[1]) {
      const fn = rpc[m[2] as string];
      if (!fn) return fail(`demo: no function ${m[2]}`, '', 404);
      const out = json(fn(structuredClone(body)) ?? null);
      if (method === 'POST' && !/_refs$/.test(m[2] as string)) persist();
      return out;
    }
    const table = m[2] as string;
    let out: Row[];
    if (method === 'GET') {
      out = sorted(where(t(table), url.searchParams), url.searchParams.get('order'));
      const limit = url.searchParams.get('limit');
      if (limit) out = out.slice(0, Number(limit));
    } else if (method === 'POST') {
      out = [body].flat().map((r: Row) => ({
        id: uuid(),
        created_at: now(),
        updated_at: now(),
        revision: 1,
        sort_order: 0,
        ...r,
      }));
      t(table).push(...out);
    } else {
      out = where(t(table), url.searchParams);
      if (method === 'PATCH') for (const r of out) Object.assign(r, body);
      if (method === 'DELETE') db[table] = t(table).filter((r) => !out.includes(r));
    }
    if (method !== 'GET') persist();
    out = out.map((r) => embed(table, r));
    if ((headers.get('Accept') ?? '').includes('vnd.pgrst.object'))
      return out.length === 1
        ? json(out[0])
        : json(
            {
              code: 'PGRST116',
              message: 'no rows',
              details: `The result contains ${out.length} rows`,
            },
            406,
          );
    return method === 'GET' || (headers.get('Prefer') ?? '').includes('return=representation')
      ? json(out)
      : new Response(null, { status: 204 });
  } catch (e) {
    return e instanceof RpcError ? fail(e.message, e.details) : fail(String(e));
  }
}

/** A session that never leaves this module: getSession() and onAuthStateChange() work, nothing is signed in anywhere. */
const session = JSON.stringify({
  access_token: 'demo',
  refresh_token: 'demo',
  token_type: 'bearer',
  expires_in: 3e8,
  expires_at: Math.floor(Date.now() / 1000) + 3e8,
  user: {
    id: USER_ID,
    aud: 'authenticated',
    email: 'you@demo',
    app_metadata: {},
    user_metadata: {},
    created_at: now(),
  },
});
export const createDemoClient = () =>
  createSupabaseClient('http://demo.invalid', 'demo', {
    global: { fetch: demoFetch },
    auth: {
      storage: {
        getItem: (k: string) => (k.endsWith('-user') ? null : session),
        setItem: () => {},
        removeItem: () => {},
      },
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

/** The demo's half of uploadAsset(): the resized files become data: URLs, which the preview on the other origin can show. */
export async function demoStoreAsset(
  meta: Row,
  variants: Array<{
    name: string;
    blob: Blob;
    mimeType: string;
    width: number | null;
    height: number | null;
  }>,
) {
  const dup = t('assets').find((a) => a.site_id === meta.siteId && a.sha256 === meta.sha256);
  if (dup)
    return {
      kind: 'duplicate' as const,
      assetId: dup.id as string,
      filename: dup.filename as string,
    };
  const id = uuid();
  const toDataUrl = (b: Blob) =>
    new Promise<string>((res) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.readAsDataURL(b);
    });
  // Only what a page needs: the small file for the library, the 960 for the page. The original only when nothing smaller exists.
  const keep = variants.filter((v) => v.name === '960' || v.name === '320');
  const used = keep.some((v) => v.name === '960')
    ? keep
    : [...keep, variants[0] as (typeof variants)[0]];
  const asset_variants = await Promise.all(
    used.map(async (v) => ({
      name: v.name,
      key: await toDataUrl(v.blob),
      mime_type: v.mimeType,
      width: v.width,
      height: v.height,
      size: v.blob.size,
    })),
  );
  t('assets').push({
    id,
    site_id: meta.siteId,
    filename: meta.filename,
    mime_type: meta.mimeType,
    size: meta.size,
    width: meta.width,
    height: meta.height,
    sha256: meta.sha256,
    alt: '',
    decorative: false,
    caption: '',
    tags: [],
    focal_x: 0.5,
    focal_y: 0.5,
    created_at: now(),
    asset_variants,
  });
  persist();
  return { kind: 'uploaded' as const, assetId: id, urls: {} };
}
