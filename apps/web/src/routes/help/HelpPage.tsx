import {
  Badge,
  Kbd,
  PanelBody,
  PanelHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Text,
} from '@synclab/ui';
import { getPlannedRoutes } from '../../app/registry/routes';
import { KEYBOARD_SHORTCUTS, formatShortcutKeys } from '../../app/registry/shortcuts';
import {
  ContentPanel,
  PageHeader,
  PageLayout,
  PageSection,
  SectionHeader,
} from '../../layouts/page-layout/PageLayout';

export default function HelpPage() {
  const planned = getPlannedRoutes();

  return (
    <PageLayout variant="docs">
      <PageHeader
        title="Help & Platform Roadmap"
        description="Reference for active Phase 03 shell capabilities, keyboard navigation, and modules scheduled for upcoming phases."
      />

      <PageSection>
        <SectionHeader
          title="Keyboard Navigation"
          description="Global shortcuts automatically yield when focus is inside inputs, textareas, or editable controls."
        />
        <ContentPanel>
          <PanelHeader>
            <span className="text-xs font-medium text-[var(--foreground)]">Shortcut Reference</span>
          </PanelHeader>
          <PanelBody className="divide-y divide-[var(--border)]">
            {KEYBOARD_SHORTCUTS.map((shortcut) => (
              <div
                key={shortcut.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--foreground)]">{shortcut.label}</p>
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

      <PageSection>
        <SectionHeader
          title="Planned Modules"
          description="Listed transparently below without creating broken navigation routes or fake placeholder screens."
        />
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Module</TableHead>
              <TableHead>Purpose</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {planned.map((route) => (
              <TableRow key={route.id}>
                <TableCell className="font-medium text-[var(--foreground)]">
                  {route.label}
                </TableCell>
                <TableCell>{route.description}</TableCell>
                <TableCell>
                  <Badge tone="neutral">{route.plannedPhase ?? 'Planned'}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Text size="xs" tone="subtle">
          Full architecture specifications and phase reports live under docs/ in the repository.
        </Text>
      </PageSection>
    </PageLayout>
  );
}
