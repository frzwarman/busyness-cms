import { packById } from '@siteos/business-packs';
import { fontStacks, themePresets } from '@siteos/design-system';
import {
  PREVIEW_PROTOCOL_VERSION,
  type PreviewToStudioMessage,
  type StudioToPreviewMessage,
} from '@siteos/schemas';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { hasAccounts, savedDemoSite } from '@/lib/mode';
import { PREVIEW_URL, SITE_SANDBOX, usePreviewBridge } from '@/lib/preview-bridge';
import { cn } from '@/lib/utils';
import { doorSites, round, samplePage } from './door-sites';

/** How long a site stands before the next one: the first change comes early, so that the door is seen to move. */
const HOLD = 2600;
const FIRST_HOLD = 1400;
const v = PREVIEW_PROTOCOL_VERSION;
type Choice = { pack: string; preset: string; slug: string };
const choose = (pack: string): Choice => ({
  pack,
  preset: packById(pack)?.suggestedPreset ?? 'minimal',
  slug: '/',
});

/** The front door: one sentence and a finished website. index.html draws the same first view before this loads. */
export function Door() {
  const [now, setNow] = useState(() => choose(round[0] as string));
  const [shown, setShown] = useState<Choice | null>(null);
  const [touched, setTouched] = useState(false);
  const [held, setHeld] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [saved, setSaved] = useState(savedDemoSite);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const latest = useRef(now);
  latest.current = now;

  const send = usePreviewBridge(
    frame,
    useCallback((m: PreviewToStudioMessage) => {
      if (m.type === 'siteos:ready') setReady(true);
      if (m.type === 'siteos:rendered') {
        setFailed(!m.ok);
        if (m.ok) setShown(latest.current);
      }
      if (m.type === 'siteos:navigate') {
        setTouched(true);
        setNow((c) => ({ ...c, slug: m.slug }));
      }
    }, []),
  );
  const post = useCallback(
    (type: 'siteos:render' | 'siteos:prepare', c: Choice) =>
      send({
        v,
        type,
        payload: samplePage(c.pack, c.preset, c.slug),
      } satisfies StudioToPreviewMessage),
    [send],
  );
  useEffect(() => {
    if (ready) post('siteos:render', now);
  }, [ready, now, post]);

  // Once round the six businesses, the next one rendered ahead; then the door waits for the visitor.
  const next = touched ? undefined : round[round.indexOf(now.pack) + 1];
  const moving = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    if (!next || !moving || shown !== now || held || hidden) return;
    post('siteos:prepare', choose(next));
    const t = setTimeout(() => setNow(choose(next)), now.pack === round[0] ? FIRST_HOLD : HOLD);
    return () => clearTimeout(t);
  }, [next, moving, shown, now, held, hidden, post]);

  useEffect(() => {
    const seen = () => {
      setHidden(document.hidden);
      setSaved(savedDemoSite()); // coming back from the editor, or from another tab
    };
    // Focus moving into the frame means somebody pressed something in the site.
    const left = () => document.activeElement === frame.current && setTouched(true);
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('blur', left);
    const ro = new ResizeObserver(
      ([e]) => e && setSize({ w: e.contentRect.width, h: e.contentRect.height }),
    );
    if (box.current) ro.observe(box.current);
    return () => {
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('blur', left);
      ro.disconnect();
    };
  }, []);
  useEffect(() => {
    if (shown || failed) return;
    const t = setTimeout(() => setFailed(true), 12_000);
    return () => clearTimeout(t);
  }, [shown, failed]);
  // On a phone the names are one row: keep the current one in it.
  useEffect(() => {
    const row = names.current;
    const el = row?.querySelector<HTMLElement>(`[data-pack="${now.pack}"]`);
    if (row && el && row.scrollWidth > row.clientWidth)
      row.scrollTo({ left: el.offsetLeft - 16, behavior: moving ? 'smooth' : 'instant' });
  }, [now.pack, moving]);

  const pick = (c: Partial<Choice>) => {
    setTouched(true);
    setNow((old) => ({ ...old, ...c }));
  };
  const retry = () => {
    setFailed(false);
    setReady(false);
    setAttempt((n) => n + 1);
  };
  const site = doorSites[now.pack] as (typeof doorSites)[string];
  // Laid out as wide as a real screen and drawn smaller; on a phone it is simply the phone page.
  const hold = {
    onPointerEnter: (e: React.PointerEvent) => e.pointerType === 'mouse' && setHeld(true),
    onPointerLeave: () => setHeld(false),
  };
  const width = size.w < 640 ? size.w : Math.max(1280, size.w);
  const scale = width ? size.w / width : 1;

  return (
    // The round pauses under the mouse and ends at the first press or focus: nothing changes under a visitor who is choosing.
    <main className="door" onFocus={() => setTouched(true)} onPointerDown={() => setTouched(true)}>
      <header className="door-top">
        <span className="door-logo">
          <span>S</span>SiteOS
        </span>
        {saved && (
          <a href="/demo" className="door-saved">
            Continue with {saved}
          </a>
        )}
        {hasAccounts && <a href="/sign-in">Sign in</a>}
      </header>
      <h1 className="door-line">
        A website for{' '}
        <span key={now.pack} className="door-swap">
          <em>{site.who.replace(' ', '\u00a0')}</em>, {site.ending}
        </span>
      </h1>
      <section className="door-pick" aria-label="Choose a site" {...hold}>
        <div ref={names} className="door-names" role="group" aria-label="Business">
          {Object.entries(doorSites).map(([id, s]) => (
            <button
              key={id}
              type="button"
              data-pack={id}
              aria-pressed={id === now.pack}
              onClick={() => pick(choose(id))}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="door-styles" role="group" aria-label="Style">
          {themePresets.map((t) => (
            <button
              key={t.id}
              type="button"
              title={t.name}
              aria-label={`${t.name} style`}
              aria-pressed={t.id === now.preset}
              onClick={() => pick({ preset: t.id })}
              style={{
                background: t.tokens.colors.background,
                color: t.tokens.colors.primary,
                fontFamily: fontStacks[t.tokens.typography.headingFont].stack,
              }}
            >
              Aa
            </button>
          ))}
        </div>
        <a className="door-go" href={`/demo?pack=${now.pack}&preset=${now.preset}`}>
          Make it yours, no account <ArrowRight aria-hidden="true" />
        </a>
        <p className="door-note">
          The businesses are made up. The sites work: scroll, press things.
        </p>
      </section>
      <div ref={box} className={cn('door-site', shown && 'is-live')} {...hold}>
        <iframe
          key={attempt}
          ref={frame}
          title={`A finished website for ${site.who}: ${site.name}`}
          src={`${PREVIEW_URL}?view=site`}
          sandbox={SITE_SANDBOX}
          style={{ width, height: size.h / scale, transform: `scale(${scale})` }}
        />
        {failed && (
          <p role="alert">
            The live site did not load, this is a picture of it.
            <button type="button" className="door-retry" onClick={retry}>
              <RefreshCw aria-hidden="true" /> Try again
            </button>
          </p>
        )}
      </div>
    </main>
  );
}
