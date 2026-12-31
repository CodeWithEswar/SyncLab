import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Avatar, getAvatarGradientStyle, hashAvatarSeed, isSafeAvatarUrl } from '@synclab/ui';
import {
  DEFAULT_AVATAR_PREFERENCES,
  loadAvatarPreferences,
  resolveUserAvatar,
  validateAndReadAvatarFile,
} from '../features/account/useAvatarPreferences';

describe('Centralized premium avatar system', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('produces identical deterministic hashes and 3D gradient styles for the same seed', () => {
    expect(hashAvatarSeed('user-123')).toBe(hashAvatarSeed('user-123'));
    expect(hashAvatarSeed('user-123')).not.toBe(hashAvatarSeed('user-456'));
    expect(getAvatarGradientStyle('user-123')).toEqual(getAvatarGradientStyle('user-123'));
    expect(getAvatarGradientStyle('user-123', 'indigo')).not.toEqual(
      getAvatarGradientStyle('user-123', 'rose'),
    );
  });

  it('validates avatar URLs strictly and rejects unsafe schemes and SVG data URIs', () => {
    expect(isSafeAvatarUrl('https://lh3.googleusercontent.com/a/photo')).toBe(
      'https://lh3.googleusercontent.com/a/photo',
    );
    expect(isSafeAvatarUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(
      'data:image/png;base64,iVBORw0KGgo=',
    );
    expect(isSafeAvatarUrl('http://insecure.example.com/a.png')).toBeNull();
    expect(isSafeAvatarUrl('javascript:alert(1)')).toBeNull();
    expect(isSafeAvatarUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
    expect(isSafeAvatarUrl('   ')).toBeNull();
  });

  it('enforces avatar resolution priority across custom, provider, and generated modes', () => {
    const providerUrl = 'https://lh3.googleusercontent.com/a/avatar';
    const customUrl = 'data:image/webp;base64,UklGRg==';

    expect(
      resolveUserAvatar({
        userId: 'u1',
        displayName: 'Alice',
        providerAvatarUrl: providerUrl,
        prefs: DEFAULT_AVATAR_PREFERENCES,
      }),
    ).toEqual({ src: providerUrl, seed: 'u1', palette: null, variant: 'auto' });

    expect(
      resolveUserAvatar({
        userId: 'u1',
        displayName: 'Alice',
        providerAvatarUrl: providerUrl,
        prefs: { mode: 'generated', palette: 'teal', variation: 2, customDataUrl: customUrl },
      }),
    ).toEqual({ src: null, seed: 'u1:v2', palette: 'teal', variant: 'generated' });

    expect(
      resolveUserAvatar({
        userId: 'u1',
        displayName: 'Alice',
        providerAvatarUrl: providerUrl,
        prefs: { mode: 'custom', palette: null, variation: 0, customDataUrl: customUrl },
      }),
    ).toEqual({ src: customUrl, seed: 'u1', palette: null, variant: 'auto' });
  });

  it('falls back cleanly to a 3D gradient orb when a provider image fails to load', () => {
    const { container } = render(
      <Avatar name="Chintu" src="https://broken.example.com/missing.png" seed="user-abc" />,
    );

    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    if (img) fireEvent.error(img);

    expect(container.querySelector('img')).toBeNull();
    const avatar = screen.getByRole('img', { name: 'Chintu' });
    expect(avatar.style.backgroundImage).toContain('radial-gradient');
  });

  it('supports initials emergency fallback and rejects SVG or oversized custom files', async () => {
    render(<Avatar name="Ada Lovelace" variant="initials" />);
    expect(screen.getByText('AL')).toBeInTheDocument();

    const svgFile = new File(['<svg></svg>'], 'evil.svg', { type: 'image/svg+xml' });
    const svgResult = await validateAndReadAvatarFile(svgFile);
    expect(svgResult.ok).toBe(false);

    const bigFile = new File([new Uint8Array(300 * 1024)], 'big.png', { type: 'image/png' });
    const bigResult = await validateAndReadAvatarFile(bigFile);
    expect(bigResult.ok).toBe(false);
  });

  it('isolates persisted avatar preferences per userId', () => {
    window.localStorage.setItem(
      'synclab-avatar-prefs:user-a',
      JSON.stringify({ mode: 'generated', palette: 'rose', variation: 3, customDataUrl: null }),
    );
    expect(loadAvatarPreferences('user-a').palette).toBe('rose');
    expect(loadAvatarPreferences('user-b')).toEqual(DEFAULT_AVATAR_PREFERENCES);
  });
});
