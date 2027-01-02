import { useState } from 'react';
import type { DomainTemplateV1 } from '@synclab/core';
import { Accordion, Alert, Badge, Button, Icon, cn } from '@synclab/ui';
import {
  InspectorContent,
  InspectorFooter,
  InspectorHeader,
  InspectorIdRow,
  InspectorMetadata,
  InspectorMetadataRow,
  InspectorSection,
  ResponsiveInspector,
} from '../../components/inspection';
import {
  formatConflictStrategy,
  getTemplateIcon,
  getTemplateTargetStudio,
} from './template-meta';

export interface TemplateInspectorProps {
  readonly template: DomainTemplateV1 | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onUseTemplate: (template: DomainTemplateV1) => void;
}

/**
 * Adaptive detail viewer for Dataset Studio domain templates.
 * Reuses the shared `ResponsiveInspector` shell so mobile users get a
 * full-screen edge-to-edge sheet and desktop users keep template context visible.
 */
export function TemplateInspector({
  template,
  open,
  onOpenChange,
  onUseTemplate,
}: TemplateInspectorProps) {
  const [expanded, setExpanded] = useState(false);
  // Preserve last rendered template during exit transition to avoid blank-panel flash.
  const [lastTemplate, setLastTemplate] = useState<DomainTemplateV1 | null>(template);
  if (template && template !== lastTemplate) {
    setLastTemplate(template);
  }
  const active = template ?? lastTemplate;

  const target = active ? getTemplateTargetStudio(active.templateId) : null;

  return (
    <ResponsiveInspector open={open} onOpenChange={onOpenChange} expanded={expanded}>
      {active && target ? (
        <>
          <InspectorHeader
            title={active.name}
            badge={
              <Badge tone="neutral" size="compact" className="font-mono">
                v{active.version}
              </Badge>
            }
            expanded={expanded}
            onToggleExpand={() => setExpanded((prev) => !prev)}
            closeLabel="Close template details"
          />

          <InspectorIdRow
            label="Template ID"
            value={active.templateId}
            copyLabel="Copy template ID"
            trailing={
              <Badge tone="neutral" size="compact">
                {target.label}
              </Badge>
            }
          />

          <InspectorContent className="space-y-6">
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/60 text-[var(--foreground)]">
                <Icon name={getTemplateIcon(active.templateId)} size={18} />
              </div>
              <p className="min-w-0 text-sm leading-relaxed text-[var(--foreground-muted)]">
                {active.description}
              </p>
            </div>

            <Alert
              tone="info"
              title="Laboratory simulation template"
              description={active.laboratoryOnlyNotice}
            />

            <InspectorSection title="Specification">
              <InspectorMetadata>
                <InspectorMetadataRow label="Version" value={`v${active.version}`} mono />
                <InspectorMetadataRow
                  label="Conflict policy"
                  value={formatConflictStrategy(active.conflictStrategy)}
                />
                <InspectorMetadataRow label="Opens in" value={target.label} />
                <InspectorMetadataRow
                  label="Collections"
                  value={active.requiredCollections.length}
                  mono
                />
                <InspectorMetadataRow
                  label="Commands"
                  value={active.supportedCommands.length}
                  mono
                />
                <InspectorMetadataRow
                  label="Assertions"
                  value={active.supportedAssertions.length}
                  mono
                />
              </InspectorMetadata>
            </InspectorSection>

            <InspectorSection
              title="Required collections"
              description="Collections expected when instantiating or simulating this domain."
            >
              <div className="flex flex-wrap gap-1.5">
                {active.requiredCollections.map((collection) => (
                  <span
                    key={collection}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-[var(--radius-inline-code)] border border-[var(--border)] bg-[var(--surface-elevated)]/45 px-2.5 py-1 font-mono text-xs text-[var(--foreground)]',
                    )}
                  >
                    <Icon name="database" size={12} className="text-[var(--foreground-muted)]" />
                    {collection}
                  </span>
                ))}
              </div>
            </InspectorSection>

            <InspectorSection
              title="Supported commands"
              description="Typed domain mutations validated by this template."
            >
              <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-panel)] border border-[var(--border)]">
                {active.supportedCommands.map((cmd) => (
                  <li
                    key={cmd}
                    className="flex min-w-0 items-center gap-2.5 px-3 py-2 text-xs text-[var(--foreground)]"
                  >
                    <Icon name="code" size={13} className="text-[var(--foreground-muted)]" />
                    <span className="truncate font-mono">{cmd}</span>
                  </li>
                ))}
              </ul>
            </InspectorSection>

            <InspectorSection
              title="Verified assertions"
              description="Invariant checks available in Chaos Studio and Playground runs."
            >
              <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-panel)] border border-[var(--border)]">
                {active.supportedAssertions.map((assertion) => (
                  <li
                    key={assertion}
                    className="flex min-w-0 items-center gap-2.5 px-3 py-2 text-xs text-[var(--foreground)]"
                  >
                    <Icon name="shield" size={13} className="text-[var(--foreground-muted)]" />
                    <span className="truncate font-mono">{assertion}</span>
                  </li>
                ))}
              </ul>
            </InspectorSection>

            <Accordion title="Technical details">
              <InspectorMetadata>
                <InspectorMetadataRow label="Template ID" value={active.templateId} mono />
                <InspectorMetadataRow label="Schema version" value={active.version} mono />
                <InspectorMetadataRow
                  label="Raw conflict strategy"
                  value={active.conflictStrategy}
                  mono
                />
              </InspectorMetadata>
            </Accordion>
          </InspectorContent>

          <InspectorFooter className="justify-between">
            <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              trailingIcon={<Icon name="arrowRight" size={14} />}
              onClick={() => onUseTemplate(active)}
            >
              Open in {target.label}
            </Button>
          </InspectorFooter>
        </>
      ) : null}
    </ResponsiveInspector>
  );
}
