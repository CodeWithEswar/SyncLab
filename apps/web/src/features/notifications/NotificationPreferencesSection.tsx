import {
  Alert,
  Badge,
  Button,
  PanelBody,
  PanelHeader,
  Skeleton,
  Switch,
  useToast,
} from '@synclab/ui';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NOTIFICATION_CATEGORY_META,
  type NotificationCategory,
} from '@synclab/permissions';
import type { WebConfig } from '../../env';
import { ContentPanel } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { useNotificationMutations, useNotificationPreferencesQuery } from './useNotifications';

export function NotificationPreferencesSection({ config }: { readonly config: WebConfig }) {
  const { accessMode } = useAuth();
  const { notify } = useToast();
  const isAuthenticated = accessMode === 'authenticated';

  const prefsQuery = useNotificationPreferencesQuery(config);
  const { updatePreferences } = useNotificationMutations(config);

  if (!isAuthenticated) {
    return (
      <ContentPanel>
        <PanelHeader>
          <span className="text-xs font-medium text-[var(--foreground)]">In-app notifications</span>
        </PanelHeader>
        <PanelBody>
          <Alert
            tone="info"
            title="Sign in to manage notification preferences"
            description="Guest sessions remain isolated locally and do not receive cloud workspace notifications."
          />
        </PanelBody>
      </ContentPanel>
    );
  }

  const current = prefsQuery.data?.preferences ?? DEFAULT_NOTIFICATION_PREFERENCES;

  const handleToggle = (category: NotificationCategory, checked: boolean) => {
    if (category === 'permissions' || updatePreferences.isPending) return;
    void updatePreferences
      .mutateAsync({ ...current, [category]: checked, permissions: true })
      .then(() => notify({ title: 'Notification preferences saved', variant: 'success' }))
      .catch(() =>
        notify({ title: 'Unable to update notification preferences', variant: 'error' }),
      );
  };

  return (
    <div className="space-y-4">
      <ContentPanel>
        <PanelHeader className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--foreground)]">
            Notification categories
          </span>
          <Badge tone="neutral" size="sm">
            In-app only
          </Badge>
        </PanelHeader>
        <PanelBody className="divide-y divide-[var(--border)]">
          {prefsQuery.isLoading ? (
            [0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center justify-between gap-4 py-3.5">
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-32 rounded-full" />
                  <Skeleton className="h-3 w-64 max-w-full rounded-full" />
                </div>
                <Skeleton className="h-5 w-9 rounded-full" />
              </div>
            ))
          ) : prefsQuery.isError ? (
            <div className="flex flex-col items-start gap-2 py-2">
              <p className="text-xs text-[var(--foreground-muted)]">
                Unable to load your notification preferences.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void prefsQuery.refetch()}
              >
                Retry
              </Button>
            </div>
          ) : (
            NOTIFICATION_CATEGORY_META.map((cat) => (
              <div
                key={cat.id}
                className="flex flex-wrap items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-[var(--foreground)]">
                      {cat.label}
                    </span>
                    {cat.mandatory ? (
                      <Badge tone="protected" size="sm">
                        Required
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--foreground-muted)]">
                    {cat.description}
                  </p>
                </div>
                <Switch
                  aria-label={`${cat.label} notifications`}
                  checked={cat.mandatory ? true : current[cat.id]}
                  disabled={cat.mandatory || updatePreferences.isPending}
                  onCheckedChange={(checked) => handleToggle(cat.id, checked)}
                />
              </div>
            ))
          )}
        </PanelBody>
      </ContentPanel>

      <Alert
        tone="info"
        title="Delivery channel"
        description="SyncLab currently delivers in-app notifications only with live Realtime updates. Email, SMS, and browser push delivery are not yet configured."
      />
    </div>
  );
}
