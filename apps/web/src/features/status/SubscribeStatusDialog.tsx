import { Button, Dialog, DialogContent, Icon, useCopyToClipboard, useToast } from '@synclab/ui';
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

  const base = resolveStatusBaseUrl(apiBaseUrl);
  const feeds = [
    {
      id: 'rss',
      label: 'RSS 2.0 feed',
      url: `${base}/status/rss.xml`,
      description: 'Compatible with most feed readers and team chat RSS integrations.',
    },
    {
      id: 'atom',
      label: 'Atom 1.0 feed',
      url: `${base}/status/atom.xml`,
      description: 'Structured XML feed with stable incident entry IDs and timestamps.',
    },
  ] as const;

  const handleCopy = async (label: string, url: string) => {
    await copy(url);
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
        description="Follow incident and maintenance updates using standard XML feeds."
        className="max-w-lg"
      >
        <div className="space-y-3 pt-1">
          {feeds.map((feed) => (
            <div
              key={feed.id}
              className="flex flex-col gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)] p-3.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--foreground)]">{feed.label}</div>
                  <p className="text-xs text-[var(--foreground-muted)]">{feed.description}</p>
                </div>
                <Button size="sm" variant="secondary" asChild>
                  <a href={feed.url} target="_blank" rel="noreferrer">
                    Open
                    <Icon name="externalLink" size={14} />
                  </a>
                </Button>
              </div>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-[var(--radius-inline-code)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--foreground-secondary)]">
                  {feed.url}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleCopy(feed.label, feed.url)}
                >
                  <Icon name="copy" size={14} />
                  Copy
                </Button>
              </div>
            </div>
          ))}
          <p className="text-xs text-[var(--foreground-muted)]">
            Email, SMS, and webhook subscriptions are not currently enabled. Use RSS or Atom in your
            monitoring tool or Slack/Discord feed integration.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
