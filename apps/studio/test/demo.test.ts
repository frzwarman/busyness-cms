import {
  createEntry,
  createRedirect,
  createSupabaseClient,
  deletePage,
  getDraft,
  getPublishState,
  listEntries,
  listForms,
  listPages,
  listRedirects,
  listSubmissions,
  listVersions,
  publishPage,
  restoreVersion,
  saveDraft,
} from '@siteos/db';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The demo is chosen by address, so each test loads the modules fresh at the address it needs. */
async function at(path: string, database = true) {
  vi.resetModules();
  window.history.replaceState(null, '', path);
  vi.stubEnv('VITE_SUPABASE_URL', database ? 'http://127.0.0.1:9' : '');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', database ? 'test' : '');
  return import('../src/lib/mode');
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no network in the demo')));
});

describe('the open demo', () => {
  async function open(query = '?pack=barbershop&preset=luxury') {
    await at('/demo');
    const { supabase: db } = await import('../src/lib/supabase');
    const { openDemo } = await import('../src/demo/seed');
    const siteId = await openDemo(new URLSearchParams(query));
    const pages = await listPages(db, siteId);
    return { db, siteId, pages, home: pages.find((p) => p.slug === '/')?.id as string, openDemo };
  }

  it('seeds, edits, publishes and restores without a request', async () => {
    const { db, home } = await open();
    const first = await getDraft(db, home);
    if (!first) throw new Error('no draft');
    const edited = structuredClone(first.document);
    edited.title = 'Changed by a visitor';
    const revision = await saveDraft(db, home, first.revision, edited);
    await expect(saveDraft(db, home, first.revision, edited)).rejects.toThrow('changed elsewhere');
    expect(revision).toBe(first.revision + 1);

    await publishPage(db, home, 'Second', edited);
    expect((await getPublishState(db, home)).publishedDocument?.title).toBe('Changed by a visitor');

    const old = (await listVersions(db, home)).find((v) => v.number === 1);
    await restoreVersion(db, old?.id as string);
    expect((await getDraft(db, home))?.document.title).toBe(first.document.title);
    // Restoring changes the draft; visitors keep what was published.
    expect((await getPublishState(db, home)).publishedDocument?.title).toBe('Changed by a visitor');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('answers deleting a page, the content library, forms and redirects', async () => {
    const { db, siteId, pages } = await open();
    const about = pages.find((p) => p.slug !== '/') as (typeof pages)[number];
    await deletePage(db, about.id);
    expect((await listPages(db, siteId)).map((p) => p.id)).not.toContain(about.id);

    const before = (await listEntries(db, siteId)).length;
    const kind = (await listEntries(db, siteId))[0];
    if (kind) {
      await createEntry(db, siteId, kind.collection, kind.data as never);
      expect(await listEntries(db, siteId)).toHaveLength(before + 1);
    }

    await createRedirect(db, siteId, '/old', '/');
    expect((await listRedirects(db, siteId))[0]).toMatchObject({ fromPath: '/old', toPath: '/' });

    const form = (await listForms(db, siteId))[0];
    if (!form) throw new Error('the pack has no form');
    await db.from('form_submissions').insert({
      site_id: siteId,
      form_id: form.id,
      data: { name: 'Sari' },
      meta: { page: '/' },
      status: 'new',
    });
    expect((await listSubmissions(db, siteId, { formId: form.id }))[0]?.data).toEqual({
      name: 'Sari',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('continues with the same choice, starts again with another, and follows a second tab', async () => {
    const { db, siteId, openDemo } = await open();
    expect(await openDemo(new URLSearchParams('?pack=barbershop&preset=luxury'))).toBe(siteId);
    expect(await openDemo(new URLSearchParams(''))).toBe(siteId);
    const key = Object.keys(localStorage).find((k) => k === 'siteos:demo:v1') as string;
    const other = JSON.parse(localStorage.getItem(key) as string);
    other.sites[0].name = 'Renamed in the other tab';
    localStorage.setItem(key, JSON.stringify(other));
    window.dispatchEvent(new StorageEvent('storage', { key }));
    const { data } = await db.from('sites').select('name');
    expect(data?.[0]?.name).toBe('Renamed in the other tab');
    expect(await openDemo(new URLSearchParams('?pack=cafe&preset=editorial'))).not.toBe(siteId);
  });

  it('asks before another choice replaces a site the visitor changed, and only then', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { db, openDemo } = await open();
    const gym = () => openDemo(new URLSearchParams('?pack=gym&preset=modern'));
    const untouched = await gym();
    expect(ask).not.toHaveBeenCalled();

    const home = (await listPages(db, untouched))[0]?.id as string;
    const draft = await getDraft(db, home);
    if (!draft) throw new Error('no draft');
    await saveDraft(db, home, draft.revision, { ...draft.document, title: 'Mine' });
    const hotel = () => openDemo(new URLSearchParams('?pack=hotel&preset=luxury'));
    expect(await hotel()).toBe(untouched);
    expect((await getDraft(db, home))?.document.title).toBe('Mine');
    expect(ask).toHaveBeenCalledOnce();
    ask.mockReturnValue(true);
    expect(await hotel()).not.toBe(untouched);
    // The gym's editor may still be open in another tab: its next save says so instead of failing quietly.
    await expect(saveDraft(db, home, 2, draft.document)).rejects.toThrow('changed elsewhere');
    ask.mockRestore();
  });

  it('works with browser storage blocked', async () => {
    vi.stubGlobal(
      'localStorage',
      new Proxy({} as Storage, {
        get() {
          throw new DOMException('denied', 'SecurityError');
        },
      }),
    );
    try {
      const { pages } = await open();
      expect(pages.length).toBeGreaterThan(1);
      const { savedDemoSite } = await import('../src/lib/mode');
      expect(savedDemoSite()).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('gives the visitor the same forms the door showed', async () => {
    const { db, siteId, pages } = await open('?pack=hotel&preset=luxury');
    const { samplePage } = await import('../src/pages/door-sites');
    const forms = await listForms(db, siteId);
    let compared = 0;
    for (const p of pages) {
      const made = (await getDraft(db, p.id))?.document.sections ?? [];
      const door = samplePage('hotel', 'luxury', p.slug).page.sections;
      for (const [i, s] of made.entries()) {
        if (s.type !== 'contact-form') continue;
        const mine = forms.find((f) => f.id === s.props.formId)?.fields;
        expect((door[i]?.props.form as { fields: unknown } | undefined)?.fields).toEqual(mine);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(0);
  });
});

describe('the one switch', () => {
  it('shows the door to a stranger and the app to a signed-in owner', async () => {
    expect(await at('/')).toMatchObject({ isDemo: false, hasAccounts: true, atDoor: true });
    expect((await at('/sign-in')).atDoor).toBe(false);
    expect((await at('/?code=abc')).atDoor).toBe(false);
    expect((await at('/demo/sites/x')).isDemo).toBe(true);
    localStorage.setItem('sb-project-auth-token', '{}');
    expect((await at('/')).atDoor).toBe(false);
  });

  it('without database values is the door and the demo only', async () => {
    for (const path of ['/', '/login', '/sign-in', '/sites/x'])
      expect(await at(path, false)).toMatchObject({ hasAccounts: false, atDoor: true });
    expect((await at('/demo', false)).atDoor).toBe(false);
  });

  it('never loads the demo backend outside /demo', async () => {
    const loaded = vi.fn();
    vi.doMock('../src/demo/backend', () => {
      loaded();
      return { createDemoClient: () => createSupabaseClient('http://demo.invalid', 'demo') };
    });
    await at('/sites/x');
    await import('../src/lib/supabase');
    await import('../src/router');
    expect(loaded).not.toHaveBeenCalled();
    await at('/demo');
    await import('../src/lib/supabase');
    expect(loaded).toHaveBeenCalledOnce();
    vi.doUnmock('../src/demo/backend');
  });
});
