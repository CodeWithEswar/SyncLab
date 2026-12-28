import { useEffect, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router';
import {
  Alert,
  Badge,
  Button,
  FieldDescription,
  FieldError,
  FieldLabel,
  FormField,
  Input,
  KeyValueList,
  PanelBody,
  PanelHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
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

/**
 * Account management page exposing ONLY real, verified identity and session
 * information (no fake device lists, IP addresses, security scores, or MFA UI).
 */
export default function AccountPage() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const { status, accessMode, identity, getAccessToken, signOut } = useAuth();

  const [displayName, setDisplayName] = useState(identity?.displayName ?? '');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [profileCreatedAt, setProfileCreatedAt] = useState<string | null>(
    identity?.createdAt ?? null,
  );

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
          profile?: { displayName?: string; createdAt?: string };
        };
        if (data.profile?.displayName) setDisplayName(data.profile.displayName);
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

        <TabsContent value="profile">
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

        <TabsContent value="security">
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
                    { label: 'MFA Enrollment', value: 'Deferred (not enforced in Phase 04)' },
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
                  Self-service account deletion is deferred until multi-tenant workspace ownership
                  and retention rules are introduced in Phase 05+.
                </p>
              </PanelBody>
            </ContentPanel>
          </PageSection>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
