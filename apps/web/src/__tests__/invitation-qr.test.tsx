import { useState } from 'react';
import jsQR from 'jsqr';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AlertDialog,
  AlertDialogContent,
  MotionProvider,
  ThemeProvider,
  ToastProvider,
  TooltipProvider,
} from '@synclab/ui';
import {
  buildBrandedQrSvg,
  isLocalOriginUrl,
  rasterizeBrandedQrToRgba,
} from '../features/invitations/qr-code';
import { BrandedQRCode } from '../features/invitations/BrandedQRCode';
import { CreateWorkspaceInvitationDialog } from '../features/invitations/CreateWorkspaceInvitationDialog';
import { WorkspaceInvitationShareDialog } from '../features/invitations/WorkspaceInvitationShareDialog';

const MOCK_WORKSPACE = {
  id: '00000000-0000-4000-8000-0000000000aa',
  name: 'Alpha Lab',
  slug: 'alpha-lab',
  description: null,
  type: 'team' as const,
  status: 'active' as const,
  avatarConfig: null,
  role: 'owner' as const,
  memberCount: 2,
  projectCount: 1,
  createdAt: '2026-12-30T00:00:00.000Z',
  updatedAt: '2026-12-30T00:00:00.000Z',
};

const MOCK_INVITATION = {
  id: '00000000-0000-4000-8000-000000000111',
  workspaceId: MOCK_WORKSPACE.id,
  emailNormalized: 'engineer@example.test',
  role: 'editor' as const,
  status: 'pending' as const,
  expiresAt: new Date(Date.now() + 72 * 3_600_000).toISOString(),
  createdAt: new Date().toISOString(),
};

function wrap(ui: React.ReactElement) {
  return render(
    <ThemeProvider defaultMode="dark">
      <MotionProvider>
        <TooltipProvider>
          <ToastProvider>
            <main>{ui}</main>
          </ToastProvider>
        </TooltipProvider>
      </MotionProvider>
    </ThemeProvider>,
  );
}

describe('Branded QR Code Generation & Real Decoding (jsQR)', () => {
  const URLS = [
    'https://synclab.app/invitations/accept?token=short-token-123',
    'https://synclab.app/invitations/accept?token=ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-',
    'https://app.staging.synclab.example.com/invitations/accept?token=4kF9qLp2xR7vN8mW3jB6cT1hZ5yD0sG4eA2uK8wM9pQ',
  ];

  it('decodes rounded branded QR codes with center logo occlusion to the exact invitation URL', () => {
    for (const url of URLS) {
      for (const includeLogo of [true, false]) {
        for (const scale of [4, 8]) {
          const { data, width, height } = rasterizeBrandedQrToRgba(url, { scale, includeLogo });
          const decoded = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' });
          expect(decoded?.data).toBe(url);
        }
      }
    }
  });

  it('produces a self-contained SVG with rounded modules, 4-module quiet zone, and embedded logo', () => {
    const svg = buildBrandedQrSvg(URLS[1] ?? '', { size: 512, includeLogo: true });
    expect(svg).toContain('A0.28,0.28');
    expect(svg).toContain('<path d="');
    expect(svg).toContain('stroke-width="1.75"'); // SyncLab convergence mark
    expect(svg).not.toMatch(/href="https?:/i);
    expect(svg).not.toContain('engineer@example.test');
  });

  it('renders pure JSX SVG without dangerouslySetInnerHTML and detects local origins', () => {
    const { container } = render(<BrandedQRCode value={URLS[0] ?? ''} />);
    expect(container.querySelector('svg[role="img"]')).not.toBeNull();
    expect(isLocalOriginUrl('http://localhost:5173/invitations/accept?token=abc')).toBe(true);
    expect(isLocalOriginUrl('http://127.0.0.1:5173/invitations/accept?token=abc')).toBe(true);
    expect(isLocalOriginUrl('https://synclab.app/invitations/accept?token=abc')).toBe(false);
  });
});

describe('CreateWorkspaceInvitationDialog & WorkspaceInvitationShareDialog', () => {
  beforeAll(() => {
    if (!Element.prototype.hasPointerCapture) {
      Element.prototype.hasPointerCapture = () => false;
    }
    if (!Element.prototype.releasePointerCapture) {
      Element.prototype.releasePointerCapture = () => undefined;
    }
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = () => undefined;
    }
  });
  it('enforces assignable roles strictly for admins and submits expiration choice', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    wrap(
      <CreateWorkspaceInvitationDialog
        open
        onOpenChange={vi.fn()}
        workspace={MOCK_WORKSPACE}
        actorRole="admin"
        busy={false}
        error={null}
        onSubmit={onSubmit}
      />,
    );

    const dialog = await screen.findByRole('dialog', { name: 'New invitation' });
    const d = within(dialog);

    await user.click(d.getByRole('combobox', { name: 'Role' }));
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).queryByRole('option', { name: 'Admin' })).toBeNull();
    expect(within(listbox).queryByRole('option', { name: 'Owner' })).toBeNull();
    expect(within(listbox).getByRole('option', { name: 'Editor' })).toBeInTheDocument();
    expect(within(listbox).getByRole('option', { name: 'Viewer' })).toBeInTheDocument();
    await user.click(within(listbox).getByRole('option', { name: 'Viewer' }));

    await user.type(d.getByLabelText(/Recipient email/i), 'new.user@example.test');
    await user.click(d.getByRole('radio', { name: '24h' }));
    await user.click(d.getByRole('button', { name: 'Generate invitation' }));

    expect(onSubmit).toHaveBeenCalledWith({
      email: 'new.user@example.test',
      role: 'viewer',
      expiresInHours: 24,
    });
  });

  it('shows link and QR tabs for the same token, honest manual copy, and localhost notice', async () => {
    const user = userEvent.setup();
    const shareUrl = 'http://localhost:5173/invitations/accept?token=abc123def456';
    const { baseElement } = wrap(
      <WorkspaceInvitationShareDialog
        open
        onOpenChange={vi.fn()}
        workspace={MOCK_WORKSPACE}
        invitation={MOCK_INVITATION}
        shareUrl={shareUrl}
      />,
    );

    const dialog = await screen.findByRole('dialog', { name: 'Share invitation' });
    const d = within(dialog);

    expect(d.getByLabelText('Shareable invitation URL')).toHaveValue(shareUrl);
    expect(d.getByText(/Local URL detected/i)).toBeInTheDocument();
    expect(d.queryByText(/Email sent/i)).toBeNull();
    expect(d.queryByText(/Invitation delivered/i)).toBeNull();

    await user.click(d.getByRole('tab', { name: 'QR code' }));
    expect(d.getByRole('img', { name: /QR code to join Alpha Lab/i })).toBeInTheDocument();
    expect(d.getByRole('button', { name: 'Download PNG' })).toBeInTheDocument();
    expect(d.getByRole('button', { name: 'SVG' })).toBeInTheDocument();

    const axeResults = await axe.run(baseElement, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(axeResults.violations).toEqual([]);
  });

  it('keeps AlertDialog open with a loading button when preventCloseOnConfirm and loading are set', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    function ControlledAlert() {
      const [loading, setLoading] = useState(false);
      return (
        <AlertDialog open onOpenChange={vi.fn()}>
          <AlertDialogContent
            title="Regenerate invitation?"
            description="Previously shared links will stop working."
            confirmLabel="Regenerate"
            loading={loading}
            preventCloseOnConfirm
            onConfirm={() => {
              onConfirm();
              setLoading(true);
            }}
          />
        </AlertDialog>
      );
    }

    wrap(<ControlledAlert />);
    const dialog = await screen.findByRole('alertdialog', { name: 'Regenerate invitation?' });
    const d = within(dialog);
    const confirmButton = d.getByRole('button', { name: 'Regenerate' });

    await user.click(confirmButton);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alertdialog', { name: 'Regenerate invitation?' })).toBeInTheDocument();
    expect(confirmButton).toHaveAttribute('aria-busy', 'true');
    expect(confirmButton).toBeDisabled();
    expect(d.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(confirmButton.querySelector('.animate-spin')).not.toBeNull();
  });
});
