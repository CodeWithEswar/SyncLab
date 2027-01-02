import type { CapabilityDescriptor } from '@synclab/protocol';
import {
  Badge,
  Button,
  CopyableValue,
  Icon,
  KeyValueList,
  Sheet,
  SheetContent,
} from '@synclab/ui';

export interface CapabilityDetailsSheetProps {
  readonly capability: CapabilityDescriptor | null;
  readonly serverObserved: boolean;
  readonly serverSupports: boolean | null;
  readonly onOpenChange: (open: boolean) => void;
  readonly onNavigateModule: (route: string) => void;
}

function availabilityTone(
  availability: CapabilityDescriptor['availability'],
): 'success' | 'warning' | 'neutral' | 'danger' {
  switch (availability) {
    case 'available':
      return 'success';
    case 'experimental':
      return 'warning';
    case 'disabled':
    case 'unsupported':
      return 'neutral';
    case 'unavailable':
      return 'danger';
    case 'unknown':
    default:
      return 'neutral';
  }
}

export function CapabilityDetailsSheet({
  capability,
  serverObserved,
  serverSupports,
  onOpenChange,
  onNavigateModule,
}: CapabilityDetailsSheetProps) {
  if (!capability) return null;

  return (
    <Sheet open={Boolean(capability)} onOpenChange={onOpenChange}>
      <SheetContent
        title={capability.displayName}
        description={capability.description}
        className="w-full sm:max-w-md"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={availabilityTone(capability.availability)} className="capitalize">
              {capability.availability}
            </Badge>
            <Badge tone="neutral" size="compact">
              {capability.moduleLabel}
            </Badge>
          </div>

          <KeyValueList
            items={[
              {
                label: 'Client support',
                value: capability.clientSupport ? 'Supported' : 'Not implemented',
              },
              {
                label: 'Server support',
                value: serverObserved
                  ? serverSupports
                    ? 'Advertised by server'
                    : 'Not advertised'
                  : capability.serverSupport
                    ? 'Contract supported (offline)'
                    : 'Not implemented',
              },
              {
                label: 'Module',
                value: capability.moduleLabel,
              },
            ]}
          />

          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--foreground)]">Availability notes</p>
            <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
              {capability.availabilityNote}
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--foreground)]">Capability identifier</p>
            <CopyableValue value={capability.capability} label="Copy capability identifier" />
          </div>

          <Button
            size="sm"
            variant="outline"
            className="w-full"
            onClick={() => {
              onOpenChange(false);
              onNavigateModule(capability.moduleRoute);
            }}
          >
            <Icon name="externalLink" size={14} />
            Open {capability.moduleLabel}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
