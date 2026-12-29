import {
  getDraft,
  getSite,
  listPages,
  listSites,
  saveDraft,
  updateSiteSettings,
  updateTheme,
} from '@siteos/db';
import { registry } from '@siteos/sections';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  lazyRouteComponent,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { lazy, Suspense, useMemo } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { EditorPersistence } from '@/editor/EditorProvider';
import { EditorErrorBoundary } from '@/editor/ErrorBoundary';
import { requireSession } from '@/lib/auth';
import { isDemo } from '@/lib/mode';
import { supabase } from '@/lib/supabase';

const EditorProvider = lazy(() =>
  import('@/editor/EditorProvider').then((m) => ({ default: m.EditorProvider })),
);
const EditorShell = lazy(() =>
  import('@/editor/EditorShell').then((m) => ({ default: m.EditorShell })),
);

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5_000, retry: 1 } },
});

const sitesQuery = { queryKey: ['sites'], queryFn: () => listSites(supabase) };
const pagesQuery = (siteId: string) => ({
  queryKey: ['pages', siteId],
  queryFn: () => listPages(supabase, siteId),
});
const draftQuery = (pageId: string) => ({
  queryKey: ['draft', pageId],
  queryFn: () => getDraft(supabase, pageId),
  staleTime: Number.POSITIVE_INFINITY,
});

const rootRoute = createRootRoute({
  component: () => (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Outlet />
      </TooltipProvider>
    </QueryClientProvider>
  ),
});

// Signed out, both / and /login show the front door (main.tsx draws it without this router when it can).
const doorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  beforeLoad: async () => {
    if ((await supabase.auth.getSession()).data.session) throw redirect({ to: '/' });
  },
  component: lazyRouteComponent(() => import('@/pages/Door'), 'Door'),
});

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  component: lazyRouteComponent(() => import('@/pages/LoginPage'), 'LoginPage'),
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: requireSession,
  loader: async () => {
    if (isDemo) {
      const { openDemo } = await import('@/demo/seed');
      const siteId = await openDemo(new URLSearchParams(location.search));
      queryClient.clear();
      throw redirect({ to: '/sites/$siteId', params: { siteId }, search: {}, replace: true });
    }
    const site = (await queryClient.ensureQueryData(sitesQuery))[0];
    if (!site) throw redirect({ to: '/new-site' });
    throw redirect({ to: '/sites/$siteId', params: { siteId: site.id } });
  },
  component: () => null,
});

const newSiteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/new-site',
  beforeLoad: requireSession,
  component: lazyRouteComponent(() => import('@/pages/NewSitePage'), 'NewSitePage'),
});

const siteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sites/$siteId',
  beforeLoad: requireSession,
  loader: async ({ params }) => {
    const pages = await queryClient.ensureQueryData(pagesQuery(params.siteId));
    const home = pages.find((p) => p.slug === '/') ?? pages[0];
    if (home)
      throw redirect({
        to: '/sites/$siteId/pages/$pageId',
        params: { siteId: params.siteId, pageId: home.id },
      });
  },
  component: () => (
    <p className="p-6 text-sm text-muted-foreground">
      This site has no pages yet.{' '}
      <Link to="/" className="underline">
        Back
      </Link>
    </p>
  ),
});

function EditorRoute() {
  const { siteId, pageId } = editorRoute.useParams();
  const { data: site, error: siteError } = useQuery({
    queryKey: ['sites', siteId],
    queryFn: () => getSite(supabase, siteId),
  });
  const { data: pages } = useQuery(pagesQuery(siteId));
  const { data: draft, error: draftError } = useQuery(draftQuery(pageId));
  const error = siteError ?? draftError;
  const persistence = useMemo<EditorPersistence>(
    () => ({
      initialRevision: draft?.revision ?? 1,
      savePage: (doc, rev) => saveDraft(supabase, pageId, rev, doc),
      saveTheme: (theme) => updateTheme(supabase, siteId, theme),
      saveSettings: (settings) => updateSiteSettings(supabase, siteId, settings),
    }),
    [pageId, siteId, draft?.revision],
  );
  // Memoized: the provider reloads its state whenever this object identity changes, so it must only
  // change when the draft itself does (not on unrelated re-renders such as the pages list refetching).
  const normalized = useMemo(
    () => (draft ? registry.normalizeDocument(draft.document) : null),
    [draft],
  );
  if (error)
    return (
      <p className="p-6 text-sm text-destructive">Could not load this page: {error.message}</p>
    );
  if (site === null || draft === null)
    return (
      <main className="grid min-h-dvh place-content-center justify-items-center gap-2 p-6 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">
          This page no longer exists{isDemo && ' in this browser'}.
        </h1>
        <a href={isDemo ? '/demo' : '/'} className="p-3 underline underline-offset-4">
          Open your site
        </a>
      </main>
    );
  if (!site || !pages || draft === undefined)
    return <p className="p-6 text-sm text-muted-foreground">Loading your draft…</p>;
  if (!normalized) return null;
  const { document, issues } = normalized;
  if (issues.length) console.warn('Sections kept but not editable:', issues);
  const canEdit = site.role !== 'viewer';
  return (
    <EditorProvider
      key={`${pageId}:${draft.revision}`}
      page={document}
      theme={site.theme}
      settings={site.settings}
      pages={pages}
      siteName={site.name}
      siteId={siteId}
      siteSlug={site.slug}
      businessType={site.businessType}
      persistence={persistence}
      canEdit={canEdit}
      canPublish={['owner', 'admin', 'publisher'].includes(site.role)}
    >
      <EditorShell />
    </EditorProvider>
  );
}

const editorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sites/$siteId/pages/$pageId',
  beforeLoad: requireSession,
  loader: ({ params }) =>
    Promise.all([
      queryClient.ensureQueryData(pagesQuery(params.siteId)),
      queryClient.ensureQueryData(draftQuery(params.pageId)),
    ]),
  component: () => (
    <EditorErrorBoundary>
      <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading your draft…</p>}>
        <EditorRoute />
      </Suspense>
    </EditorErrorBoundary>
  ),
});

// Only under /demo: what was published, as visitors see it.
const liveRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/live/$',
  component: lazyRouteComponent(() => import('@/demo/LivePage'), 'LivePage'),
});

export const router = createRouter({
  basepath: isDemo ? '/demo' : '/',
  routeTree: rootRoute.addChildren([
    doorRoute,
    signInRoute,
    indexRoute,
    newSiteRoute,
    siteRoute,
    editorRoute,
    ...(isDemo ? [liveRoute] : []),
  ]),
  defaultPendingComponent: () => <p className="p-6 text-sm text-muted-foreground">Loading…</p>,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
