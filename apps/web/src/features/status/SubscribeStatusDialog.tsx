import { useState } from 'react';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Icon,
  Tooltip,
  useCopyToClipboard,
  useToast,
} from '@synclab/ui';
import { resolveStatusBaseUrl } from './status-api';

export interface SubscribeStatusDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly apiBaseUrl: string;
}

/**
 * Subscription dialog exposing only genuinely supported public syndication feeds
 * (RSS 2.0 and Atom 1.0). Never advertises unimplemented email/SMS/Slack channels.
 */
export function SubscribeStatusDialog({
  open,
  onOpenChange,
  apiBaseUrl,
}: SubscribeStatusDialogProps) {
  const { copy } = useCopyToClipboard();
  const { notify } = useToast();
  const [copiedId, setCopiedId] = useState<'rss' | 'atom' | null>(null);

  const base = resolveStatusBaseUrl(apiBaseUrl);
  const feeds = [
    {
      id: 'rss',
      label: 'RSS 2.0 feed',
      format: 'RSS',
      url: `${base}/status/rss.xml`,
      description: 'Works with most feed readers and team chat RSS integrations.',
    },
    {
      id: 'atom',
      label: 'Atom 1.0 feed',
      format: 'ATOM',
      url: `${base}/status/atom.xml`,
      description: 'Structured XML with stable incident entry IDs and UTC timestamps.',
    },
  ] as const;

  const handleCopy = async (id: 'rss' | 'atom', label: string, url: string) => {
    await copy(url);
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((current) => (current === id ? null : current));
    }, 2000);
    notify({
      title: `${label} copied`,
      description: 'Paste the URL into your preferred feed reader.',
      variant: 'success',
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Subscribe to status updates"
        description="Follow incident and maintenance updates via standard XML feeds."
        className="w-[calc(100vw-2rem)] max-w-[30rem]"
      >
        <div className="space-y-3 pt-1">
          {feeds.map((feed) => {
            const isCopied = copiedId === feed.id;
            return (
              <div
                key={feed.id}
                className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/70 p-3.5 sm:p-4"
              >
                <div className="flex flex-nowrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--foreground-secondary)]"
                    >
                      <Icon name="globe" size={15} />
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--foreground)]">
                          {feed.label}
                        </span>
                        <Badge tone="neutral" size="compact" className="font-mono text-[0.625rem]">
                          {feed.format}
                        </Badge>
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
                        {feed.description}
                      </p>
                    </div>
                  </div>

                  <Tooltip content={`Open ${feed.label} in a new tab`}>
                    <Button
                      size="sm"
                      variant="ghost"
                      asChild
                      className="h-8 shrink-0 whitespace-nowrap px-2.5 text-xs text-[var(--foreground-secondary)] hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
                    >
                      <a
                        href={feed.url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${feed.label}`}
                      >
                        <span className="hidden sm:inline">Open</span>
                        <Icon name="externalLink" size={14} />
                      </a>
                    </Button>
                  </Tooltip>
                </div>

                <div className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--background)] p-1 pl-3.5">
                  <code className="min-w-0 flex-1 truncate font-mono text-[0.6875rem] text-[var(--foreground-secondary)] sm:text-xs">
                    {feed.url}
                  </code>
                  <Button
                    size="sm"
                    variant={isCopied ? 'secondary' : 'outline'}
                    className="h-7 shrink-0 whitespace-nowrap px-3 text-xs"
                    onClick={() => void handleCopy(feed.id, feed.label, feed.url)}
                  >
                    <Icon name={isCopied ? 'check' : 'copy'} size={13} />
                    <span>{isCopied ? 'Copied' : 'Copy'}</span>
                  </Button>
                </div>
              </div>
            );
          })}

          <div className="flex items-start gap-2 border-t border-[var(--border)] pt-3 text-[0.6875rem] leading-relaxed text-[var(--foreground-muted)]">
            <Icon
              name="info"
              size={14}
              className="mt-0.5 shrink-0 text-[var(--foreground-subtle)]"
            />
            <p>
              Email, SMS, and webhook subscriptions are not currently enabled. Paste either feed URL
              into your monitoring tool or Slack/Discord RSS integration.
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
