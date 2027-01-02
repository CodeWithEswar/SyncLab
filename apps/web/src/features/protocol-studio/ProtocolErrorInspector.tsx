import type { ProtocolErrorCatalogEntry } from '@synclab/protocol';
import { Badge, CodeBlock, CopyableValue, Sheet, SheetContent } from '@synclab/ui';
import {
  buildErrorExampleSnippet,
  formatRetryLabel,
  retryDispositionTone,
} from './protocol-studio-helpers';

export interface ProtocolErrorInspectorProps {
  readonly entry: ProtocolErrorCatalogEntry | null;
  readonly onOpenChange: (open: boolean) => void;
}

export function ProtocolErrorInspector({ entry, onOpenChange }: ProtocolErrorInspectorProps) {
  if (!entry) return null;

  return (
    <Sheet open={Boolean(entry)} onOpenChange={onOpenChange}>
      <SheetContent
        title={entry.code}
        description="Protocol error contract from @synclab/protocol"
        className="w-full sm:max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={retryDispositionTone(entry.retry)} size="compact">
              {formatRetryLabel(entry.retry)}
            </Badge>
            <Badge tone="neutral" size="compact" className="font-mono">
              {entry.retry}
            </Badge>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--foreground)]">Summary</p>
            <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
              {entry.summary}
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--foreground)]">Machine-readable code</p>
            <CopyableValue value={entry.code} label="Copy error code" />
          </div>

          <CodeBlock
            title="Illustrative synthetic trigger"
            language="json"
            code={buildErrorExampleSnippet(entry.code)}
            allowCopy
            allowExpand
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
