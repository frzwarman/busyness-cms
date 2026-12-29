import { getPublishState, getSite, listPages, listRedirects, listSites } from '@siteos/db';
import {
  type PageDocument,
  type PageSummary,
  PREVIEW_PROTOCOL_VERSION,
  type PreviewToStudioMessage,
  type ThemeTokens,
} from '@siteos/schemas';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PREVIEW_URL, SITE_SANDBOX, usePreviewBridge } from '@/lib/preview-bridge';
import { supabase } from '@/lib/supabase';

type Live = {
  siteId: string;
  name: string;
  theme: ThemeTokens;
  pages: PageSummary[];
  page: PageDocument | null;
};

/** What the public site does with a request, asked of the demo's own store: page, else redirect, else not found. */
async function load(slug: string): Promise<Live | { redirect: string } | null> {
  const newest = (await listSites(supabase)).at(-1);
  const site = newest && (await getSite(supabase, newest.id));
  if (!site) return null;
  const pages = await listPages(supabase, site.id);
  const hit = pages.find((p) => p.slug === slug);
  const page = hit ? (await getPublishState(supabase, hit.id)).publishedDocument : null;
  if (!page) {
    const to = (await listRedirects(supabase, site.id)).find((r) => r.fromPath === slug)?.toPath;
    if (to?.startsWith('/')) return { redirect: to };
  }
  return { siteId: site.id, name: site.name, theme: site.theme, pages, page };
}

export function LivePage() {
  const slug = `/${useParams({ strict: false })._splat ?? ''}`;
  const navigate = useNavigate();
  const frame = useRef<HTMLIFrameElement>(null);
  const [live, setLive] = useState<Live | null | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const siteId = live?.siteId;

  const go = useCallback(
    (to: string, replace = false) =>
      void navigate({ to: '/live/$', params: { _splat: to.replace(/^\//, '') }, replace }),
    [navigate],
  );
  const send = usePreviewBridge(
    frame,
    useCallback(
      (m: PreviewToStudioMessage) => {
        if (m.type === 'siteos:ready') setReady(true);
        if (m.type === 'siteos:navigate') go(m.slug);
        if (m.type === 'siteos:submitted' && siteId) {
          // The edge worker's part: the message arrives in the inbox, without the form's own hidden fields.
          const data = Object.fromEntries(
            Object.entries(m.data).filter(([k]) => !k.startsWith('_') && k !== 'website'),
          );
          void supabase
            .from('form_submissions')
            .insert({
              site_id: siteId,
              form_id: m.formId,
              data,
              meta: { page: slug },
              status: 'new',
            })
            .then();
        }
      },
      [go, siteId, slug],
    ),
  );
  useEffect(() => {
    let current = true;
    const read = () =>
      load(slug).then((r) => {
        if (!current) return;
        if (r && 'redirect' in r) go(r.redirect, true);
        else setLive(r);
      });
    void read();
    // Publishing in the editor's tab shows up here.
    addEventListener('storage', read);
    return () => {
      current = false;
      removeEventListener('storage', read);
    };
  }, [slug, go]);
  useEffect(() => {
    if (!live?.page) return;
    document.title = `${live.page.title} · ${live.name}`;
    if (ready)
      send({
        v: PREVIEW_PROTOCOL_VERSION,
        type: 'siteos:render',
        payload: { page: live.page, theme: live.theme, pages: live.pages, selectedSectionId: null },
      });
  }, [ready, live, send]);

  if (live === null || (live && !live.page))
    return (
      <main className="grid min-h-dvh place-content-center gap-4 p-6 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">
          {live ? `Nothing is published at ${slug}` : 'There is no demo site in this browser yet'}
        </h1>
        <a href="/demo" className="inline-flex min-h-11 items-center justify-center underline">
          Open the editor
        </a>
      </main>
    );
  return (
    <main className="flex h-dvh flex-col">
      <a
        href="/demo"
        className="flex h-9 shrink-0 items-center justify-center gap-2 bg-black px-3 text-xs text-white"
      >
        Demo. Published in this browser only.
        <span className="font-medium underline underline-offset-4">Back to the editor</span>
      </a>
      <iframe
        ref={frame}
        title="Your published site"
        src={`${PREVIEW_URL}?view=site`}
        sandbox={SITE_SANDBOX}
        className="block min-h-0 w-full flex-1 bg-white"
      />
    </main>
  );
}
