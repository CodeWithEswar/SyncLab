import {
  Alert,
  Button,
  FieldDescription,
  FieldLabel,
  FormField,
  Kbd,
  PanelBody,
  PanelHeader,
  Select,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useTheme,
  useToast,
  type ThemeMode,
} from '@synclab/ui';
import { KEYBOARD_SHORTCUTS, formatShortcutKeys } from '../../app/registry/shortcuts';
import { useOutletContext, useSearchParams } from 'react-router';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { NotificationPreferencesSection } from '../../features/notifications/NotificationPreferencesSection';
import {
  ContentPanel,
  PageHeader,
  PageLayout,
  PageSection,
} from '../../layouts/page-layout/PageLayout';
import { usePreferencesStore } from '../../stores/preferences-store';

const THEME_OPTIONS = [
  { value: 'dark', label: 'Dark (Graphite default)' },
  { value: 'light', label: 'Light (Graphite)' },
  { value: 'system', label: 'System preference' },
] as const;

/**
 * Functional application preferences backed by `ThemeProvider` and the
 * versioned, non-sensitive Zustand preferences store.
 */
export default function SettingsPage() {
  const { mode, setMode } = useTheme();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab =
    rawTab === 'workspace' || rawTab === 'notifications' || rawTab === 'keyboard'
      ? rawTab
      : 'appearance';

  const sidebarCollapsed = usePreferencesStore((state) => state.sidebarCollapsed);
  const setSidebarCollapsed = usePreferencesStore((state) => state.setSidebarCollapsed);
  const reducedMotionOverride = usePreferencesStore((state) => state.reducedMotionOverride);
  const setReducedMotionOverride = usePreferencesStore((state) => state.setReducedMotionOverride);
  const resetSidebarLayout = usePreferencesStore((state) => state.resetSidebarLayout);
  const resetPanelLayout = usePreferencesStore((state) => state.resetPanelLayout);
  const resetAllPreferences = usePreferencesStore((state) => state.resetAllPreferences);

  return (
    <PageLayout variant="settings">
      <PageHeader
        title="Settings"
        description="Manage appearance, notification preferences, workspace layout, and keyboard shortcuts."
      />

      <Tabs
        value={activeTab}
        onValueChange={(next) => {
          if (next === 'appearance') setSearchParams({}, { replace: true });
          else setSearchParams({ tab: next }, { replace: true });
        }}
      >
        <TabsList>
          <TabsTrigger value="appearance">Appearance</TabsTrigger>
          <TabsTrigger value="workspace">Workspace Layout</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
          <TabsTrigger value="keyboard">Keyboard</TabsTrigger>
        </TabsList>

        <TabsContent value="appearance">
          <PageSection>
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">Theme & Motion</span>
              </PanelHeader>
              <PanelBody className="space-y-6">
                <FormField className="max-w-xs">
                  <FieldLabel htmlFor="pref-theme">Color theme</FieldLabel>
                  <Select
                    id="pref-theme"
                    value={mode}
                    onValueChange={(value) => setMode(value as ThemeMode)}
                    options={THEME_OPTIONS}
                  />
                  <FieldDescription>
                    Persisted locally and applied before React renders to minimize flash.
                  </FieldDescription>
                </FormField>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-5">
                  <div className="min-w-0">
                    <FieldLabel htmlFor="pref-sidebar-collapsed">
                      Start with collapsed sidebar
                    </FieldLabel>
                    <FieldDescription>
                      Switches the desktop rail to icon-only mode (60px wide) with tooltips.
                    </FieldDescription>
                  </div>
                  <Switch
                    id="pref-sidebar-collapsed"
                    checked={sidebarCollapsed}
                    onCheckedChange={setSidebarCollapsed}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-5">
                  <div className="min-w-0">
                    <FieldLabel htmlFor="pref-reduced-motion">Always reduce motion</FieldLabel>
                    <FieldDescription>
                      Forces Framer Motion to suppress spatial transitions regardless of OS setting.
                    </FieldDescription>
                  </div>
                  <Switch
                    id="pref-reduced-motion"
                    checked={reducedMotionOverride === 'reduce'}
                    onCheckedChange={(checked) =>
                      setReducedMotionOverride(checked ? 'reduce' : 'system')
                    }
                  />
                </div>
              </PanelBody>
            </ContentPanel>
          </PageSection>
        </TabsContent>

        <TabsContent value="workspace">
          <PageSection>
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Layout Controls
                </span>
              </PanelHeader>
              <PanelBody className="space-y-5">
                <Alert
                  tone="info"
                  title="Local storage only"
                  description="Only non-sensitive UI layout preferences are stored in your browser. No authentication tokens or secrets are stored here."
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      resetSidebarLayout();
                      notify({ title: 'Sidebar expanded to default', variant: 'info' });
                    }}
                  >
                    Reset sidebar layout
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      resetPanelLayout();
                      notify({ title: 'Workspace panel layout reset', variant: 'info' });
                    }}
                  >
                    Reset panel layout
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => {
                      resetAllPreferences();
                      setMode('dark');
                      notify({ title: 'Default UI preferences restored', variant: 'success' });
                    }}
                  >
                    Restore defaults
                  </Button>
                </div>
              </PanelBody>
            </ContentPanel>
          </PageSection>
        </TabsContent>

        <TabsContent value="notifications">
          <PageSection>
            <NotificationPreferencesSection config={config} />
          </PageSection>
        </TabsContent>

        <TabsContent value="keyboard">
          <PageSection>
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Supported Shortcuts
                </span>
              </PanelHeader>
              <PanelBody className="divide-y divide-[var(--border)]">
                {KEYBOARD_SHORTCUTS.map((shortcut) => (
                  <div
                    key={shortcut.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--foreground)]">
                        {shortcut.label}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                        {shortcut.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {formatShortcutKeys(shortcut).map((key) => (
                        <Kbd key={key}>{key}</Kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </PanelBody>
            </ContentPanel>
          </PageSection>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
