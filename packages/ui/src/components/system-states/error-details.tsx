import { useState } from 'react';
import { redactSensitiveValue } from '../../foundations/syntax/index.js';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard.js';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { JsonViewer } from '../code/JsonViewer.js';
import { Button } from '../primitives/Button.js';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../primitives/Collapsible.js';
import type { SanitizedErrorDiagnostic } from './types.js';

const FILE_PATH_PATTERN = /(?:[A-Za-z]:\\|\/(?:Users|home|var|opt|srv|app)\/)[^\s'")]+/g;

function sanitizeDiagnosticMessage(raw: string): string {
  return raw
    .replace(FILE_PATH_PATTERN, '[path]')
    .replace(/\bat\s+(?=\[path\])/g, '')
    .replace(/\n\s*at\s+[^\n]+/g, '')
    .replace(
      /\b(?:Bearer\s+|(?:token|secret|password|api[_-]?key)\s*[:=]\s*)[^\s,]+/gi,
      '[redacted]',
    )
    .replace(/https?:\/\/\S+/gi, '[url]')
    .trim()
    .slice(0, 220);
}

export interface ErrorDetailsProps {
  readonly diagnostic: SanitizedErrorDiagnostic;
  readonly defaultOpen?: boolean;
  readonly className?: string;
}

/**
 * Expandable sanitized technical diagnostics using SyncLab's shared JsonViewer.
 * Strips stack traces, filesystem paths, and sensitive values before display.
 */
export function ErrorDetails({ diagnostic, defaultOpen = false, className }: ErrorDetailsProps) {
  const [open, setOpen] = useState(defaultOpen);
  const { status, copy } = useCopyToClipboard();

  const sanitizedPayload = redactSensitiveValue({
    category: diagnostic.category,
    message: sanitizeDiagnosticMessage(diagnostic.message || 'Unexpected error.'),
    ...(diagnostic.referenceId ? { referenceId: diagnostic.referenceId } : {}),
    ...(diagnostic.statusCode !== undefined ? { statusCode: diagnostic.statusCode } : {}),
    ...(diagnostic.route
      ? { route: /^[\w-]{1,60}$/.test(diagnostic.route) ? diagnostic.route : 'unregistered' }
      : {}),
    ...(diagnostic.appVersion ? { appVersion: diagnostic.appVersion } : {}),
    ...(diagnostic.correlationId ? { correlationId: diagnostic.correlationId } : {}),
    ...(diagnostic.recoveryHint ? { recoveryHint: diagnostic.recoveryHint } : {}),
  });

  const referenceText = diagnostic.referenceId ?? `${diagnostic.category}`;

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className={cn(
        'rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--sidebar)]',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <CollapsibleTrigger className="inline-flex items-center gap-2 text-xs font-medium text-[var(--foreground-muted)] hover:text-[var(--foreground)]">
          <Icon name={open ? 'chevronDown' : 'arrowRight'} size={14} />
          <span>Technical details</span>
          {diagnostic.referenceId ? (
            <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
              · {diagnostic.referenceId}
            </span>
          ) : null}
        </CollapsibleTrigger>
        <Button
          variant="ghost"
          size="compact"
          onClick={() => void copy(referenceText)}
          leadingIcon={<Icon name={status === 'copied' ? 'check' : 'copy'} size={13} />}
        >
          {status === 'copied' ? 'Copied' : 'Copy reference'}
        </Button>
      </div>
      <CollapsibleContent className="border-t border-[var(--border)] p-3">
        <JsonViewer
          title="Sanitized diagnostics"
          value={sanitizedPayload}
          defaultExpandedDepth={2}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}
