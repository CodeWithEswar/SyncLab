import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { WORKSPACE_AVATAR_GEOMETRY_IDS, WORKSPACE_AVATAR_PALETTE_IDS } from '@synclab/permissions';
import {
  AVATAR_PALETTES,
  AVATAR_PALETTE_IDS,
  Avatar,
  WORKSPACE_GEOMETRIES,
  WORKSPACE_GEOMETRY_IDS,
  WorkspaceAvatar,
  resolveWorkspaceGeometry,
} from '@synclab/ui';
import {
  DEFAULT_WORKSPACE_AVATAR_PREFS,
  loadWorkspaceAvatarPreferences,
  resolveWorkspaceAvatar,
  saveWorkspaceAvatarPreferences,
} from '../features/workspaces/useWorkspaceAvatarPreferences';

describe('Unified User & Workspace Avatar System', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('provides 26 curated palettes and 10 distinct geometry families in parity with @synclab/permissions', () => {
    expect(AVATAR_PALETTES).toHaveLength(26);
    expect(WORKSPACE_GEOMETRIES).toHaveLength(10);
    expect([...WORKSPACE_AVATAR_PALETTE_IDS]).toEqual([...AVATAR_PALETTE_IDS]);
    expect([...WORKSPACE_AVATAR_GEOMETRY_IDS]).toEqual([...WORKSPACE_GEOMETRY_IDS]);
  });

  it('keeps user avatars circular and workspace avatars rounded-square', () => {
    render(
      <div>
        <Avatar name="Alice" seed="user-1" />
        <WorkspaceAvatar name="Sync Lab" seed="ws-1" />
      </div>,
    );

    const userEl = screen.getByRole('img', { name: 'Alice' });
    const wsEl = screen.getByRole('img', { name: 'Sync Lab' });
    expect(userEl.className).toContain('rounded-full');
    expect(wsEl.className).not.toContain('rounded-full');
    expect(wsEl.querySelector('svg')).not.toBeNull();
  });

  it('preserves workspace avatar identity across renames when seeded by workspace ID', () => {
    const first = resolveWorkspaceAvatar({
      workspaceId: 'ws-uuid-123',
      name: 'Original Name',
      prefs: DEFAULT_WORKSPACE_AVATAR_PREFS,
    });
    const renamed = resolveWorkspaceAvatar({
      workspaceId: 'ws-uuid-123',
      name: 'Completely Different Name',
      prefs: DEFAULT_WORKSPACE_AVATAR_PREFS,
    });
    expect(first.seed).toBe(renamed.seed);
    expect(resolveWorkspaceGeometry(first.seed)).toBe(resolveWorkspaceGeometry(renamed.seed));
  });

  it('falls back cleanly to deterministic geometric art when custom workspace image breaks', () => {
    const { container } = render(
      <WorkspaceAvatar
        name="Sync Platform"
        seed="ws-broken"
        src="https://broken.example.com/logo.png"
      />,
    );

    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    if (img) fireEvent.error(img);

    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('isolates persisted workspace avatar preferences by workspaceId', () => {
    saveWorkspaceAvatarPreferences('ws-a', {
      mode: 'generated',
      palette: 'cyan',
      geometry: 'orbit',
      variation: 2,
      customDataUrl: null,
    });
    expect(loadWorkspaceAvatarPreferences('ws-a').palette).toBe('cyan');
    expect(loadWorkspaceAvatarPreferences('ws-a').geometry).toBe('orbit');
    expect(loadWorkspaceAvatarPreferences('ws-b')).toEqual(DEFAULT_WORKSPACE_AVATAR_PREFS);
  });
});
