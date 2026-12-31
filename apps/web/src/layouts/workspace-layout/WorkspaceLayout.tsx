import { PanelErrorBoundary } from '../../components/PanelErrorBoundary';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Button,
  Icon,
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  Card,
  Sheet,
  SheetContent,
  cn,
} from '@synclab/ui';

export interface WorkspaceLayoutProps {
  /** Key incremented when user resets panel layout preferences. */
  readonly layoutResetKey?: number;
  readonly toolbar?: ReactNode;
  readonly primary: ReactNode;
  readonly inspectorTitle?: string;
  readonly inspector?: ReactNode;
  readonly inspectorOpen: boolean;
  readonly onInspectorOpenChange: (open: boolean) => void;
  readonly bottomPanel?: ReactNode;
  readonly onResetLayout?: () => void;
  readonly className?: string;
}

/**
 * Reusable developer studio layout supporting resizable primary/inspector/bottom
 * panels on desktop and an accessible Sheet drawer for the inspector on mobile.
 */
export function WorkspaceLayout({
  layoutResetKey = 1,
  toolbar,
  primary,
  inspectorTitle = 'Inspector',
  inspector,
  inspectorOpen,
  onInspectorOpenChange,
  bottomPanel,
  onResetLayout,
  className,
}: WorkspaceLayoutProps) {
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [primarySize, setPrimarySize] = useState(68);
  const [topSize, setTopSize] = useState(70);

  useEffect(() => {
    if (
      !mobileInspectorOpen ||
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return undefined;
    }
    const mq = window.matchMedia('(min-width: 1024px)');
    if (mq.matches) {
      setMobileInspectorOpen(false);
      return undefined;
    }
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileInspectorOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [mobileInspectorOpen]);

  return (
    <Card className={cn('flex flex-col overflow-hidden', className)}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--sidebar)] px-3 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">{toolbar}</div>
        <div className="flex items-center gap-1.5">
          {onResetLayout ? (
            <Button variant="ghost" size="compact" onClick={onResetLayout}>
              Reset layout
            </Button>
          ) : null}
          {inspector ? (
            <>
              <Button
                variant="outline"
                size="compact"
                className="hidden lg:inline-flex"
                onClick={() => onInspectorOpenChange(!inspectorOpen)}
                leadingIcon={<Icon name={inspectorOpen ? 'arrowRight' : 'arrowLeft'} size={13} />}
              >
                {inspectorOpen ? 'Hide inspector' : 'Show inspector'}
              </Button>
              <Button
                variant="outline"
                size="compact"
                className="lg:hidden"
                onClick={() => setMobileInspectorOpen(true)}
              >
                Open {inspectorTitle.toLowerCase()}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {/* Desktop resizable split */}
      <div className="hidden min-h-[16rem] min-w-0 lg:flex">
        <ResizablePanelGroup key={layoutResetKey} direction="vertical" className="min-h-[16rem]">
          <ResizablePanel
            defaultSize={bottomPanel ? 70 : 100}
            minSize={40}
            onResize={(size) => setTopSize(size)}
          >
            <ResizablePanelGroup direction="horizontal" className="h-full min-h-[12rem]">
              <ResizablePanel
                defaultSize={inspector && inspectorOpen ? 68 : 100}
                minSize={35}
                onResize={(size) => setPrimarySize(size)}
              >
                <div className="h-full min-h-0 min-w-0 overflow-auto p-4">{primary}</div>
              </ResizablePanel>
              {inspector && inspectorOpen ? (
                <>
                  <ResizableHandle
                    withGrip
                    aria-label="Resize inspector panel"
                    aria-valuenow={Math.round(primarySize)}
                    aria-valuemin={35}
                    aria-valuemax={78}
                  />
                  <ResizablePanel defaultSize={32} minSize={22} maxSize={50}>
                    <aside
                      aria-label={inspectorTitle}
                      className="h-full min-h-0 min-w-0 overflow-auto bg-[var(--sidebar)] p-4"
                    >
                      <PanelErrorBoundary title="Inspector unavailable">
                        {inspector}
                      </PanelErrorBoundary>
                    </aside>
                  </ResizablePanel>
                </>
              ) : null}
            </ResizablePanelGroup>
          </ResizablePanel>
          {bottomPanel ? (
            <>
              <ResizableHandle
                aria-label="Resize bottom panel"
                aria-valuenow={Math.round(topSize)}
                aria-valuemin={40}
                aria-valuemax={82}
              />
              <ResizablePanel defaultSize={30} minSize={18} maxSize={50}>
                <div className="h-full min-h-0 min-w-0 overflow-auto bg-[var(--background)] p-4">
                  <PanelErrorBoundary>{bottomPanel}</PanelErrorBoundary>
                </div>
              </ResizablePanel>
            </>
          ) : null}
        </ResizablePanelGroup>
      </div>

      {/* Mobile / tablet single-column fallback */}
      <div className="flex min-w-0 flex-col divide-y divide-[var(--border)] lg:hidden">
        <div className="min-w-0 overflow-x-auto p-4">{primary}</div>
        {bottomPanel ? (
          <div className="min-w-0 overflow-x-auto bg-[var(--background)] p-4">
            <PanelErrorBoundary>{bottomPanel}</PanelErrorBoundary>
          </div>
        ) : null}
      </div>

      {inspector ? (
        <Sheet open={mobileInspectorOpen} onOpenChange={setMobileInspectorOpen}>
          <SheetContent
            side="right"
            overlayClassName="lg:hidden"
            className="lg:hidden"
            title={inspectorTitle}
            description="Contextual panel for narrow viewports."
          >
            <PanelErrorBoundary title="Inspector unavailable">{inspector}</PanelErrorBoundary>
          </SheetContent>
        </Sheet>
      ) : null}
    </Card>
  );
}
