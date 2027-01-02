import { useState } from 'react';
import { Button, Drawer, DrawerContent, Select } from '@synclab/ui';
import {
  DEFAULT_OPERATION_FILTERS,
  type OperationFilterState,
  type OperationSortOrder,
  type ProjectCollectionOption,
  type ProjectDeviceOption,
  type ServerOperationStatus,
} from './operations-api';

export interface OperationsFilterDrawerProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly projectName: string | null;
  readonly filters: OperationFilterState;
  readonly deviceOptions: readonly ProjectDeviceOption[];
  readonly collectionOptions: readonly ProjectCollectionOption[];
  readonly onApply: (next: OperationFilterState) => void;
  readonly onReset: () => void;
}

/**
 * Bottom Drawer for advanced mobile operation filtering. Uses temporary draft state
 * so users adjust options and commit explicitly via Apply filters (preserving project scope).
 */
export function OperationsFilterDrawer({
  open,
  onOpenChange,
  projectName,
  filters,
  deviceOptions,
  collectionOptions,
  onApply,
  onReset,
}: OperationsFilterDrawerProps) {
  const [draft, setDraft] = useState<OperationFilterState>(filters);
  const [wasOpen, setWasOpen] = useState(open);

  if (open && !wasOpen) {
    setWasOpen(true);
    setDraft(filters);
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        side="bottom"
        title="Filters"
        {...(projectName ? { description: projectName } : {})}
        className="max-h-[85dvh]"
        footer={
          <div className="flex w-full items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="flex-1"
              onClick={() => {
                setDraft(DEFAULT_OPERATION_FILTERS);
                onReset();
                onOpenChange(false);
              }}
            >
              Reset filters
            </Button>
            <Button
              size="sm"
              variant="primary"
              className="flex-1"
              onClick={() => {
                onApply(draft);
                onOpenChange(false);
              }}
            >
              Apply filters
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground-secondary)]">
              Status
            </label>
            <Select
              aria-label="Draft filter operations by status"
              value={draft.status}
              onValueChange={(v) =>
                setDraft((prev) => ({ ...prev, status: v as 'all' | ServerOperationStatus }))
              }
              options={[
                { value: 'all', label: 'All statuses' },
                { value: 'pending', label: 'Pending' },
                { value: 'applied', label: 'Acknowledged' },
                { value: 'conflicted', label: 'Conflicted' },
                { value: 'rejected', label: 'Rejected' },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground-secondary)]">
              Operation type
            </label>
            <Select
              aria-label="Draft filter operations by type"
              value={draft.type}
              onValueChange={(v) =>
                setDraft((prev) => ({
                  ...prev,
                  type: v as 'all' | 'create' | 'update' | 'delete',
                }))
              }
              options={[
                { value: 'all', label: 'All operation types' },
                { value: 'create', label: 'Record creation' },
                { value: 'update', label: 'Record update' },
                { value: 'delete', label: 'Record deletion' },
              ]}
            />
          </div>

          {deviceOptions.length > 0 ? (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground-secondary)]">
                Device
              </label>
              <Select
                aria-label="Draft filter operations by device"
                value={draft.deviceId}
                onValueChange={(v) => setDraft((prev) => ({ ...prev, deviceId: v }))}
                options={[
                  { value: 'all', label: 'All devices' },
                  ...deviceOptions.map((d) => ({ value: d.id, label: d.name })),
                ]}
              />
            </div>
          ) : null}

          {collectionOptions.length > 0 ? (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--foreground-secondary)]">
                Collection
              </label>
              <Select
                aria-label="Draft filter operations by collection"
                value={draft.collectionId}
                onValueChange={(v) => setDraft((prev) => ({ ...prev, collectionId: v }))}
                options={[
                  { value: 'all', label: 'All collections' },
                  ...collectionOptions.map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--foreground-secondary)]">
              Sort by
            </label>
            <Select
              aria-label="Draft sort operations"
              value={draft.sort}
              onValueChange={(v) =>
                setDraft((prev) => ({ ...prev, sort: v as OperationSortOrder }))
              }
              options={[
                { value: 'latest', label: 'Latest first' },
                { value: 'oldest', label: 'Oldest first' },
              ]}
            />
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
