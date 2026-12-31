import { useEffect, useRef, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router';
import {
  AVATAR_PALETTES,
  Alert,
  Avatar,
  Badge,
  Button,
  FieldDescription,
  FieldError,
  FieldLabel,
  FormField,
  Icon,
  Input,
  KeyValueList,
  PanelBody,
  PanelHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  cn,
  getAvatarGradientStyle,
  useToast,
} from '@synclab/ui';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import {
  ContentPanel,
  PageHeader,
  PageLayout,
  PageSection,
} from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import {
  resolveUserAvatar,
  useAvatarPreferences,
  validateAndReadAvatarFile,
} from './useAvatarPreferences';
import { useCurrentDeviceInfo } from './device-info';

/**
 * Account management page exposing ONLY real, verified identity and session
 * information (no fake device lists, IP addresses, security scores, or MFA UI).
 */
export default function AccountPage() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const { status, accessMode, identity, getAccessToken, signOut } = useAuth();
  const {
    prefs: avatarPrefs,
    update: updateAvatarPrefs,
    reset: resetAvatarPrefs,
  } = useAvatarPreferences(identity?.userId);
  const currentDevice = useCurrentDeviceInfo();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState(identity?.displayName ?? '');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [profileCreatedAt, setProfileCreatedAt] = useState<string | null>(
    identity?.createdAt ?? null,
  );
  const [profileAvatarUrl, setProfileAvatarUrl] = useState<string | null>(
    identity?.avatarUrl ?? null,
  );

  const resolvedAvatar = resolveUserAvatar({
    userId: identity?.userId,
    displayName: displayName || identity?.displayName || 'SyncLab User',
    providerAvatarUrl: profileAvatarUrl ?? identity?.avatarUrl,
    prefs: avatarPrefs,
  });

  const handleAvatarFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setAvatarError(null);
    const result = await validateAndReadAvatarFile(file);
    if (!result.ok) {
      setAvatarError(result.error);
      return;
    }
    updateAvatarPrefs({ mode: 'custom', customDataUrl: result.dataUrl });
    notify({
      title: 'Avatar updated',
      description: 'Saved locally in this browser.',
      variant: 'success',
    });
  };

  useEffect(() => {
    if (accessMode !== 'authenticated') return undefined;
    const controller = new AbortController();

    const loadProfile = async () => {
      const token = await getAccessToken();
      if (!token || controller.signal.aborted) return;
      try {
        const response = await fetch(`${config.VITE_API_BASE_URL}/v1/me`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!response.ok || controller.signal.aborted) return;
        const data = (await response.json()) as {
          profile?: { displayName?: string; avatarUrl?: string | null; createdAt?: string };
        };
        if (data.profile?.displayName) setDisplayName(data.profile.displayName);
        if (data.profile?.avatarUrl) setProfileAvatarUrl(data.profile.avatarUrl);
        if (data.profile?.createdAt) setProfileCreatedAt(data.profile.createdAt);
      } catch {
        // Leave fallback identity values when API is offline.
      }
    };

    void loadProfile();
    return () => controller.abort();
  }, [accessMode, config.VITE_API_BASE_URL, getAccessToken]);

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = displayName.trim();
    if (trimmed.length === 0 || trimmed.length > 80) {
      setFormError('Display name must be between 1 and 80 characters.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setFormError('Session unavailable. Sign in again to save changes.');
        return;
      }

      const response = await fetch(`${config.VITE_API_BASE_URL}/v1/me/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ displayName: trimmed }),
      });

      if (!response.ok) {
        setFormError('Unable to save profile changes right now.');
        return;
      }

      notify({
        title: 'Profile updated',
        description: 'Your display name has been saved.',
        variant: 'success',
      });
    } catch {
      setFormError('API is unreachable. Profile changes could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  if (accessMode === 'guest') {
    return (
      <PageLayout variant="settings">
        <PageHeader
          title="Account"
          description="You are currently exploring SyncLab in isolated local guest mode."
          status={<Badge tone="warning">Guest Mode</Badge>}
        />
        <Alert
          tone="info"
          title="No cloud account active"
          description="Guest sessions cannot access private workspaces, account profiles, or privileged APIs. Sign in with Google to create a persistent identity."
          action={
            <Button size="sm" onClick={() => void navigate('/auth/sign-in')}>
              Sign in with Google
            </Button>
          }
        />
      </PageLayout>
    );
  }

  return (
    <PageLayout variant="settings">
      <PageHeader
        title="Account & Security"
        description="Manage your SyncLab identity profile, inspect current session status, and review privacy rules."
      />

      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="privacy">Privacy</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="space-y-4">
          <PageSection>
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Profile picture
                </span>
              </PanelHeader>
              <PanelBody className="space-y-5">
                <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                  <Avatar
                    name={displayName || identity?.displayName || 'SyncLab User'}
                    size="xl"
                    src={resolvedAvatar.src}
                    seed={resolvedAvatar.seed}
                    palette={resolvedAvatar.palette}
                    variant={resolvedAvatar.variant}
                  />
                  <div className="min-w-0 space-y-1.5">
                    <h3 className="truncate text-base font-bold tracking-[-0.02em] text-[var(--foreground)]">
                      {displayName || identity?.displayName || 'SyncLab User'}
                    </h3>
                    <p className="text-xs text-[var(--foreground-muted)]">
                      {avatarPrefs.mode === 'custom' && avatarPrefs.customDataUrl
                        ? 'Custom image (saved locally in this browser)'
                        : avatarPrefs.mode === 'generated'
                          ? 'System-generated 3D gradient avatar'
                          : resolvedAvatar.src
                            ? `Provider profile image (${identity?.provider ?? 'oauth'})`
                            : 'System-generated 3D gradient avatar (fallback)'}
                    </p>
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                      Visible across your header, account menu, and profile settings.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={avatarPrefs.mode === 'provider' ? 'primary' : 'outline'}
                    onClick={() => updateAvatarPrefs({ mode: 'provider' })}
                  >
                    Use provider picture
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={avatarPrefs.mode === 'generated' ? 'primary' : 'outline'}
                    onClick={() => updateAvatarPrefs({ mode: 'generated' })}
                  >
                    Use generated avatar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={avatarPrefs.mode === 'custom' ? 'primary' : 'outline'}
                    leadingIcon={<Icon name="edit" size={14} />}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Upload custom image
                  </Button>
                  {avatarPrefs.customDataUrl ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => updateAvatarPrefs({ mode: 'provider', customDataUrl: null })}
                    >
                      Remove image
                    </Button>
                  ) : null}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-label="Upload custom avatar image"
                    className="sr-only"
                    onChange={(e) => void handleAvatarFileChange(e)}
                  />
                </div>

                {avatarError ? <FieldError>{avatarError}</FieldError> : null}

                <div className="space-y-3 border-t border-[var(--border)] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--foreground)]">
                      Gradient palette
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="compact"
                        variant="outline"
                        leadingIcon={<Icon name="refresh" size={13} />}
                        onClick={() =>
                          updateAvatarPrefs({
                            mode: 'generated',
                            variation: (avatarPrefs.variation + 1) % 1000,
                          })
                        }
                      >
                        Generate variation
                      </Button>
                      <Button
                        type="button"
                        size="compact"
                        variant="ghost"
                        onClick={() => {
                          resetAvatarPrefs();
                          setAvatarError(null);
                        }}
                      >
                        Reset
                      </Button>
                    </div>
                  </div>
                  <div
                    role="group"
                    aria-label="Avatar gradient palettes"
                    className="grid grid-cols-5 gap-2 sm:grid-cols-10"
                  >
                    {AVATAR_PALETTES.map((item) => {
                      const isSelected = avatarPrefs.palette === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-label={item.label}
                          aria-pressed={isSelected}
                          title={item.label}
                          onClick={() => updateAvatarPrefs({ mode: 'generated', palette: item.id })}
                          style={getAvatarGradientStyle(resolvedAvatar.seed, item.id)}
                          className={cn(
                            'relative grid size-9 cursor-pointer place-items-center justify-self-center rounded-full border transition-transform duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] motion-safe:hover:scale-105',
                            isSelected
                              ? 'border-[var(--interactive-outline)] ring-2 ring-[var(--interactive-outline)] ring-offset-2 ring-offset-[var(--background)]'
                              : 'border-white/20',
                          )}
                        >
                          {isSelected ? (
                            <Icon
                              name="check"
                              size={14}
                              strokeWidth={2.5}
                              className="text-white drop-shadow-[0_1px_2px_rgb(0_0_0_/_0.6)]"
                            />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                    Avatar customization persists locally per account in this browser. Cloud avatar
                    storage is not enabled yet.
                  </p>
                </div>
              </PanelBody>
            </ContentPanel>
          </PageSection>

          <PageSection>
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Identity Profile
                </span>
              </PanelHeader>
              <PanelBody>
                <form className="space-y-5" onSubmit={(e) => void handleSaveProfile(e)}>
                  <FormField className="max-w-sm">
                    <FieldLabel htmlFor="account-display-name" required>
                      Display name
                    </FieldLabel>
                    <Input
                      id="account-display-name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      maxLength={80}
                      invalid={Boolean(formError)}
                      aria-describedby={formError ? 'account-name-error' : 'account-name-desc'}
                    />
                    <FieldDescription id="account-name-desc">
                      Visible only to your authorized profile and future workspace members.
                    </FieldDescription>
                    {formError ? (
                      <FieldError id="account-name-error">{formError}</FieldError>
                    ) : null}
                  </FormField>

                  <KeyValueList
                    items={[
                      { label: 'Identity ID', value: identity?.userId ?? '—', mono: true },
                      { label: 'Provider', value: identity?.provider ?? '—', mono: true },
                      { label: 'Created', value: profileCreatedAt ?? '—', mono: true },
                    ]}
                  />

                  <Button type="submit" size="sm" loading={saving}>
                    Save changes
                  </Button>
                </form>
              </PanelBody>
            </ContentPanel>
          </PageSection>
        </TabsContent>

        <TabsContent value="security" className="space-y-4">
          <PageSection>
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">Current Device</span>
              </PanelHeader>
              <PanelBody className="space-y-4">
                <KeyValueList
                  items={[
                    {
                      label: 'Device type',
                      value: (
                        <Badge tone="neutral" className="font-medium">
                          {currentDevice.categoryLabel}
                        </Badge>
                      ),
                    },
                    {
                      label: 'Model',
                      value: currentDevice.model ?? 'Not exposed by browser',
                      mono: Boolean(currentDevice.model),
                    },
                    { label: 'Operating system', value: currentDevice.os, mono: true },
                    { label: 'Browser', value: currentDevice.browser, mono: true },
                  ]}
                />
                <p className="text-xs leading-relaxed text-[var(--foreground-subtle)]">
                  Detected locally from browser User-Agent Client Hints. Desktop browsers and Safari
                  intentionally withhold exact hardware model names for privacy.
                </p>
              </PanelBody>
            </ContentPanel>
          </PageSection>

          <PageSection>
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Current Session
                </span>
              </PanelHeader>
              <PanelBody className="space-y-5">
                <KeyValueList
                  items={[
                    { label: 'Session Status', value: <Badge tone="success">{status}</Badge> },
                    { label: 'Sign-In Provider', value: identity?.provider ?? '—', mono: true },
                    { label: 'MFA Enrollment', value: 'Not currently enforced' },
                  ]}
                />
                <Alert
                  tone="info"
                  title="Token revocation note"
                  description="Signing out clears local browser session state and revokes refresh tokens; already-issued short-lived access tokens remain valid until expiration."
                />
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={async () => {
                    await signOut();
                    void navigate('/auth/sign-in', { replace: true });
                  }}
                >
                  Sign out
                </Button>
              </PanelBody>
            </ContentPanel>
          </PageSection>
        </TabsContent>

        <TabsContent value="privacy">
          <PageSection>
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Data Minimization & Retention
                </span>
              </PanelHeader>
              <PanelBody className="space-y-4 text-sm text-[var(--foreground-muted)]">
                <p>
                  SyncLab stores only your immutable identity ID, display name, optional HTTPS
                  avatar URL, and timestamps in PostgreSQL. Passwords, OAuth tokens, contacts, and
                  unrelated Google account data are never stored.
                </p>
                <p>
                  Guest mode remains strictly local in browser session storage and never migrates
                  automatically into an authenticated workspace.
                </p>
                <p>
                  Self-service account deletion is not yet enabled; transfer ownership or remove
                  team workspace memberships before deleting an account.
                </p>
              </PanelBody>
            </ContentPanel>
          </PageSection>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
