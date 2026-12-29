import {
  PREVIEW_PROTOCOL_VERSION,
  type PreviewToStudioMessage,
  type StudioToPreviewMessage,
} from '@siteos/schemas';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { PREVIEW_URL, usePreviewBridge } from '@/lib/preview-bridge';
import { useDebouncedEffect } from '@/lib/use-debounced-effect';
import { cn } from '@/lib/utils';
import { useResolvedDocument } from './content/content-queries';
import { useEditor } from './EditorProvider';

const widths = { desktop: 1280, tablet: 820, mobile: 390 } as const;

export function Preview() {
  const { state, theme, pages, device, requestFocus, setPageWeight } = useEditor();
  const { resolved } = useResolvedDocument();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [timedOut, setTimedOut] = useState(false);

  // Latest payload lives in a ref so a (re)loaded iframe can be rendered immediately on 'ready'.
  const payloadRef = useRef({
    page: resolved,
    theme,
    pages,
    selectedSectionId: state.selectedSectionId,
  });
  payloadRef.current = { page: resolved, theme, pages, selectedSectionId: state.selectedSectionId };

  const sendRef = useRef<(msg: StudioToPreviewMessage) => void>(() => {});
  const onMessage = useCallback(
    (msg: PreviewToStudioMessage) => {
      if (msg.type === 'siteos:ready') {
        // Fires on first load AND whenever the iframe reloads (dev HMR, crash recovery): always re-render.
        setReady(true);
        setError(null);
        sendRef.current({
          v: PREVIEW_PROTOCOL_VERSION,
          type: 'siteos:render',
          payload: payloadRef.current,
        });
      } else if (msg.type === 'siteos:rendered') {
        setError(msg.ok ? null : (msg.error ?? 'Unknown error'));
        if (msg.ok && msg.weight) setPageWeight(msg.weight);
      } else if (msg.type === 'siteos:selected') requestFocus(msg.sectionId, msg.fieldPath);
    },
    [requestFocus, setPageWeight],
  );
  const send = usePreviewBridge(iframeRef, onMessage);
  sendRef.current = send;

  // Full render on content/theme change (debounced so typing stays smooth)…
  useDebouncedEffect(
    () => {
      if (ready)
        send({ v: PREVIEW_PROTOCOL_VERSION, type: 'siteos:render', payload: payloadRef.current });
    },
    [resolved, theme, pages, ready],
    120,
  );
  // …but selection changes are instant and don't re-render.
  useEffect(() => {
    if (ready)
      send({
        v: PREVIEW_PROTOCOL_VERSION,
        type: 'siteos:select',
        sectionId: state.selectedSectionId,
      });
  }, [ready, send, state.selectedSectionId]);

  useEffect(() => {
    if (ready) return;
    const t = setTimeout(() => setTimedOut(true), 8000);
    return () => clearTimeout(t);
  }, [ready]);
  const retry = () => {
    setReady(false);
    setTimedOut(false);
    setReloadKey((k) => k + 1);
  };

  // The page is laid out at the device's real width and drawn smaller when the column is narrower.
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const ro = new ResizeObserver(
      ([e]) => e && setBox({ w: e.contentRect.width, h: e.contentRect.height }),
    );
    if (boxRef.current) ro.observe(boxRef.current);
    return () => ro.disconnect();
  }, []);
  const [real, setReal] = useState(false);
  const phone = device === 'desktop' && window.innerWidth < 640;
  const width = phone
    ? box.w
    : device === 'desktop'
      ? Math.max(box.w, widths.desktop)
      : widths[device];
  const fit = Math.min(1, box.w / width) || 1;
  const scale = real ? 1 : fit;
  return (
    <div className="relative flex h-full flex-col">
      <div
        className={cn(
          'min-h-0 flex-1 max-sm:p-2 sm:p-4 lg:px-6 lg:pt-6',
          fit < 1 ? 'lg:pb-0' : 'lg:pb-6',
        )}
      >
        <div ref={boxRef} className={cn('h-full', real && fit < 1 && 'overflow-x-auto')}>
          <div
            className="mx-auto h-full overflow-hidden rounded-lg border bg-white shadow-sm"
            style={{ width: width * scale }}
          >
            <iframe
              key={reloadKey}
              ref={iframeRef}
              title="Live preview of the page"
              src={PREVIEW_URL}
              className="block max-w-none origin-top-left"
              style={{ width, height: box.h / scale, transform: `scale(${scale})` }}
              sandbox="allow-scripts allow-same-origin"
            />
          </div>
        </div>
      </div>
      {fit < 1 && (
        <div className="flex h-11 shrink-0 items-center justify-between px-6 text-xs text-muted-foreground max-sm:px-2">
          <span>
            {width} px wide, shown at {Math.round(scale * 100)}%
          </span>
          <ToggleGroup
            type="single"
            size="sm"
            value={real ? 'real' : 'fit'}
            onValueChange={(v) => v && setReal(v === 'real')}
            aria-label="Preview size"
          >
            <ToggleGroupItem value="fit">Fit</ToggleGroupItem>
            <ToggleGroupItem value="real">100%</ToggleGroupItem>
          </ToggleGroup>
        </div>
      )}
      {(!ready || error) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
          <div
            className={cn(
              'pointer-events-auto flex items-center gap-3 rounded-md border bg-background/95 px-3 py-2 text-xs shadow-md',
              error && 'border-destructive/40',
            )}
          >
            {error ? (
              <>
                <AlertTriangle className="size-4 text-destructive" />
                <span>The preview failed to render: {error}. Your draft is still safe.</span>
              </>
            ) : timedOut ? (
              <>
                <AlertTriangle className="size-4 text-amber-500" />
                <span>The preview did not load. Your changes are safe.</span>
                <Button size="xs" variant="outline" onClick={retry}>
                  <RefreshCw /> Retry
                </Button>
              </>
            ) : (
              <span className="text-muted-foreground">Connecting to preview…</span>
            )}
          </div>
        </div>
      )}
      <output aria-live="polite" className="sr-only">
        {device === 'desktop'
          ? 'Desktop preview'
          : device === 'tablet'
            ? 'Tablet preview, 820 pixels wide'
            : 'Mobile preview, 390 pixels wide'}
      </output>
    </div>
  );
}
