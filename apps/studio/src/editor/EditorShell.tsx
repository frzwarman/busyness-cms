import {
  FileText,
  HeartPulse,
  Images,
  Inbox,
  Layers,
  LibraryBig,
  Palette,
  Settings,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { isDemo } from '@/lib/mode';
import { useMediaQuery } from '@/lib/use-media-query';
import { cn } from '@/lib/utils';
import { AssetLibrary } from './assets/AssetLibrary';
import { BrandPanel } from './BrandPanel';
import { ContentPanel } from './content/ContentPanel';
import { useEditor } from './EditorProvider';
import { FormsPanel } from './forms/FormsPanel';
import { HealthPanel } from './health/HealthPanel';
import { Inspector } from './Inspector';
import { Navigator } from './Navigator';
import { PagesPanel } from './PagesPanel';
import { Preview } from './Preview';
import { SectionPicker } from './SectionPicker';
import { SettingsPanel } from './site/SettingsPanel';
import { TopBar } from './TopBar';

type Tool = 'pages' | 'sections' | 'assets' | 'content' | 'forms' | 'brand' | 'health' | 'settings';
const tools: Array<{ id: Tool; label: string; icon: typeof Layers }> = [
  { id: 'pages', label: 'Pages', icon: FileText },
  { id: 'sections', label: 'Sections', icon: Layers },
  { id: 'assets', label: 'Assets', icon: Images },
  { id: 'content', label: 'Content', icon: LibraryBig },
  { id: 'forms', label: 'Forms', icon: Inbox },
  { id: 'brand', label: 'Brand', icon: Palette },
  { id: 'health', label: 'Website health', icon: HeartPulse },
  { id: 'settings', label: 'Site settings', icon: Settings },
];

function ToolPanel({ tool, setTool }: { tool: Tool; setTool: (t: Tool) => void }) {
  switch (tool) {
    case 'pages':
      return <PagesPanel />;
    case 'sections':
      return <Navigator />;
    case 'assets':
      return <AssetLibrary compact />;
    case 'content':
      return <ContentPanel />;
    case 'forms':
      return <FormsPanel />;
    case 'brand':
      return <BrandPanel />;
    case 'health':
      return <HealthPanel onOpenTool={setTool} />;
    case 'settings':
      return <SettingsPanel />;
  }
}

/** Icon rail + panel on the left, live preview in the middle, inspector on the right. Panels become sheets under lg. */
function LeftPanel({ tool, setTool }: { tool: Tool; setTool: (t: Tool) => void }) {
  return (
    <div className="flex h-full min-h-0">
      <nav
        className="flex w-12 shrink-0 flex-col items-center gap-1 border-r py-2"
        aria-label="Tools"
      >
        {tools.map((t) => (
          <Tooltip key={t.id}>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => setTool(t.id)}
                aria-label={t.label}
                aria-pressed={tool === t.id}
                className={cn(
                  'grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground',
                  tool === t.id && 'bg-muted text-foreground',
                )}
              >
                <t.icon className="size-[18px]" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">{t.label}</TooltipContent>
          </Tooltip>
        ))}
      </nav>
      <div
        className="min-h-0 min-w-0 flex-1 overflow-hidden"
        role="tabpanel"
        aria-label={tools.find((t) => t.id === tool)?.label}
      >
        <div className="h-full overflow-auto">
          <ToolPanel tool={tool} setTool={setTool} />
        </div>
      </div>
    </div>
  );
}

export function EditorShell() {
  const [tool, setTool] = useState<Tool>('sections');
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  // Tailwind `lg`. Each panel is mounted once (inline or as a sheet) so field ids and labels stay unique.
  const desktop = useMediaQuery('(min-width: 64rem)');
  const { focusRequest } = useEditor();
  useEffect(() => {
    if (!focusRequest) return;
    setLeftOpen(false);
    setRightOpen(true); // a tap in the page opens its settings
  }, [focusRequest]);
  const settingsOpen = !desktop && rightOpen;
  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      {isDemo && <DemoBar />}
      <TopBar onOpenLeft={() => setLeftOpen(true)} onOpenRight={() => setRightOpen(true)} />
      <div className="flex min-h-0 flex-1">
        {desktop && (
          <aside className="w-[22rem] shrink-0 border-r" aria-label="Site tools">
            <LeftPanel tool={tool} setTool={setTool} />
          </aside>
        )}
        {/* The page keeps the room above the open settings, so every change is seen while it is made. */}
        <main className={cn('min-w-0 flex-1 bg-muted/40', settingsOpen && 'pb-[52dvh]')}>
          <Preview />
        </main>
        {desktop && (
          <aside className="w-80 shrink-0 border-l" aria-label="Section settings">
            <Inspector />
          </aside>
        )}
      </div>
      {!desktop && (
        <>
          <Sheet open={leftOpen} onOpenChange={setLeftOpen}>
            <SheetContent
              side="left"
              showCloseButton={false}
              className="gap-0 p-0 data-[side=left]:w-[22rem] data-[side=left]:max-w-[92vw]"
            >
              <SheetBar title="Site tools" />
              <div className="min-h-0 flex-1">
                <LeftPanel tool={tool} setTool={setTool} />
              </div>
            </SheetContent>
          </Sheet>
          <Sheet open={rightOpen} onOpenChange={setRightOpen} modal={false}>
            <SheetContent
              side="bottom"
              showCloseButton={false}
              aria-describedby={undefined}
              onOpenAutoFocus={(e) => e.preventDefault()}
              className="gap-0 rounded-t-2xl p-0 data-[side=bottom]:h-[52dvh]"
            >
              <SheetBar title="Section settings" />
              <div className="min-h-0 flex-1">
                <Inspector />
              </div>
            </SheetContent>
          </Sheet>
        </>
      )}
      <SectionPicker />
    </div>
  );
}

/** Closing has a row of its own, away from the buttons that change or delete something. */
function SheetBar({ title }: { title: string }) {
  return (
    <div className="flex h-11 shrink-0 items-center justify-between border-b pl-4">
      <SheetTitle className="text-sm">{title}</SheetTitle>
      <SheetClose asChild>
        <Button variant="ghost" className="h-11 rounded-none px-4">
          Done
        </Button>
      </SheetClose>
    </div>
  );
}

function DemoBar() {
  return (
    <div className="flex h-9 shrink-0 items-center justify-center gap-x-2 border-b bg-muted px-3 text-xs">
      <span>Demo. Saved only in this browser.</span>
      <button
        type="button"
        className="h-9 px-1 font-medium underline underline-offset-4"
        onClick={async () => {
          if (!window.confirm('Throw this site away and begin again at the front door?')) return;
          (await import('@/demo/backend')).resetDemo();
          window.location.assign('/');
        }}
      >
        Start over
      </button>
    </div>
  );
}
