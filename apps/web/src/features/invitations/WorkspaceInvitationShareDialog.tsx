import { useRef, useState } from 'react';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Icon,
  Input,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Timestamp,
  Tooltip,
  useToast,
} from '@synclab/ui';
import type { AssignableRole } from '@synclab/permissions';
import { SyncedWorkspaceAvatar } from '../workspaces/SyncedWorkspaceAvatar';
import type { InvitationDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import { BrandedQRCode } from './BrandedQRCode';
import {
  downloadBrandedQrPng,
  downloadBrandedQrSvg,
  isLocalOriginUrl,
  renderBrandedQrPngBlob,
} from './qr-code';

const ROLE_LABELS: Readonly<Record<AssignableRole, string>> = {
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

export interface WorkspaceInvitationShareDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly workspace: WorkspaceSummaryDto;
  readonly invitation: InvitationDto | null;
  readonly shareUrl: string | null;
}

/**
 * Responsive sharing dialog displaying the authoritative invitation link and its
 * matching locally rendered branded QR code. Both tabs reference the exact same
 * single-use token; switching tabs never regenerates the token.
 */
export function WorkspaceInvitationShareDialog({
  open,
  onOpenChange,
  workspace,
  invitation,
  shareUrl,
}: WorkspaceInvitationShareDialogProps) {
  const { notify } = useToast();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<'link' | 'qr'>('link');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState<'png' | 'svg' | null>(null);
  const [sharing, setSharing] = useState(false);

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const canCopyImage =
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function' &&
    typeof ClipboardItem !== 'undefined';

  const isLocal = shareUrl ? isLocalOriginUrl(shareUrl) : false;

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      notify({ title: 'Invitation link copied', variant: 'success' });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      inputRef.current?.focus();
      inputRef.current?.select();
      notify({
        title: 'Clipboard unavailable',
        description: 'The invitation link is selected — press Ctrl+C / Cmd+C to copy.',
        variant: 'info',
      });
    }
  };

  const handleDownloadPng = async () => {
    if (!shareUrl || downloading) return;
    setDownloading('png');
    try {
      await downloadBrandedQrPng(shareUrl, 'synclab-workspace-invitation.png', 1024);
      notify({ title: 'QR PNG downloaded', variant: 'success' });
    } catch {
      notify({ title: 'Unable to export PNG', variant: 'error' });
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadSvg = () => {
    if (!shareUrl || downloading) return;
    setDownloading('svg');
    try {
      downloadBrandedQrSvg(shareUrl, 'synclab-workspace-invitation.svg', 1024);
      notify({ title: 'QR SVG downloaded', variant: 'success' });
    } catch {
      notify({ title: 'Unable to export SVG', variant: 'error' });
    } finally {
      setDownloading(null);
    }
  };

  const handleCopyQrImage = async () => {
    if (!shareUrl || !canCopyImage) return;
    try {
      const blob = await renderBrandedQrPngBlob(shareUrl, 1024, true);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      notify({ title: 'QR image copied', variant: 'success' });
    } catch {
      notify({
        title: 'Unable to copy QR image',
        description: 'Use Download PNG instead.',
        variant: 'info',
      });
    }
  };

  const handleNativeShare = async (mode: 'link' | 'qr') => {
    if (!shareUrl || !canNativeShare || sharing) return;
    setSharing(true);
    try {
      if (mode === 'qr' && typeof navigator.canShare === 'function') {
        const blob = await renderBrandedQrPngBlob(shareUrl, 1024, true);
        const file = new File([blob], 'synclab-workspace-invitation.png', { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `Join ${workspace.name} on SyncLab`,
            text: `Join my workspace on SyncLab.`,
            files: [file],
          });
          return;
        }
      }
      await navigator.share({
        title: `Join ${workspace.name} on SyncLab`,
        text: `Join my workspace on SyncLab.`,
        url: shareUrl,
      });
    } catch (err) {
      // Ignore user cancelling the native share sheet.
      if (err instanceof DOMException && err.name === 'AbortError') return;
      await handleCopyLink();
    } finally {
      setSharing(false);
    }
  };

  return (
    <Dialog open={open && Boolean(invitation && shareUrl)} onOpenChange={onOpenChange}>
      <DialogContent
        title="Share invitation"
        hideScrollbar
        className="max-h-[90dvh] w-[min(29rem,calc(100%-1.5rem))] p-4 sm:p-5"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <p className="min-w-0 truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
              Single-use · Shown once
            </p>
            <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          </div>
        }
      >
        {invitation && shareUrl ? (
          <div className="flex flex-col gap-4">
            {/* Compact invite summary */}
            <div className="flex min-w-0 items-center justify-between gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--sidebar)] p-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <SyncedWorkspaceAvatar
                  workspaceId={workspace.id}
                  name={workspace.name}
                  avatarConfig={workspace.avatarConfig}
                  size="default"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                    {workspace.name}
                  </p>
                  <p className="truncate font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                    {invitation.emailNormalized}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <Badge tone="neutral" size="sm">
                  {ROLE_LABELS[invitation.role]}
                </Badge>
                <Timestamp
                  value={invitation.expiresAt}
                  mode="relative"
                  className="text-[0.625rem] text-[var(--foreground-subtle)]"
                />
              </div>
            </div>

            {isLocal ? (
              <div className="flex items-start gap-2 rounded-[12px] border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 py-2 text-xs text-[var(--warning-foreground)]">
                <Icon name="warning" size={14} className="mt-0.5 shrink-0" />
                <span>
                  Local URL detected — other devices cannot scan or open localhost links until
                  configured with a reachable origin.
                </span>
              </div>
            ) : null}

            <Tabs
              value={tab}
              onValueChange={(v) => setTab(v === 'qr' ? 'qr' : 'link')}
              className="w-full"
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="link">Invitation link</TabsTrigger>
                <TabsTrigger value="qr">QR code</TabsTrigger>
              </TabsList>

              <TabsContent value="link" className="mt-3 space-y-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Input
                    ref={inputRef}
                    value={shareUrl}
                    readOnly
                    aria-label="Shareable invitation URL"
                    onFocus={(e) => e.currentTarget.select()}
                    className="h-9 flex-1 font-mono text-xs"
                  />
                  <Tooltip content={copied ? 'Copied' : 'Copy link'}>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Copy invitation link"
                      onClick={() => void handleCopyLink()}
                      className="size-9 min-h-0 shrink-0 p-0"
                    >
                      <Icon name={copied ? 'check' : 'copy'} size={14} />
                    </Button>
                  </Tooltip>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {canNativeShare ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      loading={sharing}
                      onClick={() => void handleNativeShare('link')}
                      className="h-9 min-h-0 whitespace-nowrap"
                    >
                      Share link
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    leadingIcon={<Icon name={copied ? 'check' : 'copy'} size={14} />}
                    onClick={() => void handleCopyLink()}
                    className="h-9 min-h-0 whitespace-nowrap"
                  >
                    {copied ? 'Copied' : 'Copy link'}
                  </Button>
                </div>
              </TabsContent>

              <TabsContent value="qr" className="mt-3 space-y-3">
                <BrandedQRCode
                  value={shareUrl}
                  label={`QR code to join ${workspace.name} on SyncLab as ${ROLE_LABELS[invitation.role]}`}
                />

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    loading={downloading === 'png'}
                    leadingIcon={<Icon name="download" size={14} />}
                    onClick={() => void handleDownloadPng()}
                    className="h-9 min-h-0 whitespace-nowrap"
                  >
                    Download PNG
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={downloading === 'svg'}
                    onClick={handleDownloadSvg}
                    className="h-9 min-h-0 whitespace-nowrap"
                  >
                    SVG
                  </Button>
                  {canCopyImage ? (
                    <Tooltip content="Copy QR image">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label="Copy QR image"
                        onClick={() => void handleCopyQrImage()}
                        className="size-9 min-h-0 shrink-0 p-0"
                      >
                        <Icon name="copy" size={14} />
                      </Button>
                    </Tooltip>
                  ) : null}
                  {canNativeShare ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      loading={sharing}
                      onClick={() => void handleNativeShare('qr')}
                      className="h-9 min-h-0 whitespace-nowrap"
                    >
                      Share
                    </Button>
                  ) : null}
                </div>
              </TabsContent>
            </Tabs>

            <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
              Share this invitation link or QR code directly with the recipient. They must sign in
              with <span className="font-mono">{invitation.emailNormalized}</span> to accept.
            </p>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
