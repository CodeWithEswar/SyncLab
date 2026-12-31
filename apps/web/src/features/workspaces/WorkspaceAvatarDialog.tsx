import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  AVATAR_PALETTES,
  Button,
  Dialog,
  DialogContent,
  FieldError,
  Icon,
  Tooltip,
  WORKSPACE_GEOMETRIES,
  WorkspaceAvatar,
  cn,
  getAvatarGradientStyle,
  resolveAvatarPalette,
  resolveWorkspaceGeometry,
  type AvatarPaletteId,
  type WorkspaceGeometryId,
} from '@synclab/ui';
import {
  DEFAULT_WORKSPACE_AVATAR_PREFS,
  type WorkspaceAvatarPreferences,
} from './useWorkspaceAvatarPreferences';

interface AvatarDraft {
  readonly palette: AvatarPaletteId | null;
  readonly geometry: WorkspaceGeometryId | null;
  readonly variation: number;
}

export interface WorkspaceAvatarDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly workspaceId: string;
  readonly workspaceName: string;
  readonly initialPrefs: WorkspaceAvatarPreferences;
  readonly canUpdate: boolean;
  readonly saving?: boolean;
  readonly error?: string | null;
  readonly onSave: (next: WorkspaceAvatarPreferences) => void | Promise<void>;
  readonly returnFocusRef?: RefObject<HTMLElement | null>;
}

/**
 * Reusable responsive dialog for customizing generated 3D geometric workspace avatars.
 * Uses explicit draft/commit state (Cancel discards; Save persists to the cloud API).
 * Custom image upload is intentionally excluded; user profile avatars remain unaffected.
 */
export function WorkspaceAvatarDialog({
  open,
  onOpenChange,
  workspaceId,
  workspaceName,
  initialPrefs,
  canUpdate,
  saving = false,
  error = null,
  onSave,
  returnFocusRef,
}: WorkspaceAvatarDialogProps) {
  const [draft, setDraft] = useState<AvatarDraft>(() => ({
    palette: initialPrefs.palette,
    geometry: initialPrefs.geometry,
    variation: initialPrefs.variation,
  }));
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open) {
      setDraft({
        palette: initialPrefs.palette,
        geometry: initialPrefs.geometry,
        variation: initialPrefs.variation,
      });
    } else if (wasOpenRef.current) {
      const target = returnFocusRef?.current;
      if (target && target.isConnected) {
        queueMicrotask(() => {
          if (target.isConnected) target.focus();
        });
      }
    }
    wasOpenRef.current = open;
  }, [initialPrefs.geometry, initialPrefs.palette, initialPrefs.variation, open, returnFocusRef]);

  const previewSeed = draft.variation > 0 ? `${workspaceId}:v${draft.variation}` : workspaceId;
  const activeGeometry = resolveWorkspaceGeometry(previewSeed, draft.geometry);
  const activePalette = useMemo(
    () => draft.palette ?? resolveAvatarPalette(`ws:${previewSeed}`).id,
    [draft.palette, previewSeed],
  );

  const isCustomCurrently = initialPrefs.mode === 'custom' && Boolean(initialPrefs.customDataUrl);
  const hasChanges =
    isCustomCurrently ||
    draft.palette !== initialPrefs.palette ||
    draft.geometry !== initialPrefs.geometry ||
    draft.variation !== initialPrefs.variation;

  const handleOpenChange = (nextOpen: boolean) => {
    if (saving && !nextOpen) return;
    onOpenChange(nextOpen);
  };

  const handleSave = () => {
    if (!canUpdate || !hasChanges || saving) return;
    void onSave({
      ...DEFAULT_WORKSPACE_AVATAR_PREFS,
      mode: 'generated',
      palette: draft.palette,
      geometry: draft.geometry,
      variation: draft.variation,
      customDataUrl: null,
    });
  };

  const handleRestoreDefault = () => {
    setDraft({ palette: null, geometry: null, variation: 0 });
  };

  const handleShuffle = () => {
    setDraft((prev) => ({
      ...prev,
      variation: (prev.variation + 1) % 1000,
    }));
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        title="Customize workspace avatar"
        hideScrollbar
        className="max-h-[90dvh] w-[min(29rem,calc(100%-1.5rem))] p-4 sm:p-5"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              loading={saving}
              disabled={!canUpdate || !hasChanges || saving}
              onClick={handleSave}
            >
              Save changes
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {/* Live avatar preview */}
          <div className="flex items-center justify-between gap-3 rounded-[16px] border border-[var(--border)] bg-[var(--sidebar)] p-3">
            <div className="flex min-w-0 items-center gap-3">
              <WorkspaceAvatar
                name={workspaceName}
                seed={previewSeed}
                palette={draft.palette}
                geometry={draft.geometry}
                variant="generated"
                size="xl"
                className="size-12 rounded-[13px] sm:size-14 sm:rounded-[15px]"
              />
              <div className="min-w-0 space-y-0.5">
                <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                  {workspaceName}
                </p>
                <p className="text-xs text-[var(--foreground-muted)] capitalize">
                  {activeGeometry} · {activePalette}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <Tooltip content="Generate variation">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Generate variation"
                  disabled={!canUpdate || saving}
                  onClick={handleShuffle}
                  className="size-8 min-h-0 p-0"
                >
                  <Icon name="refresh" size={14} />
                </Button>
              </Tooltip>
              <Tooltip content="Restore default">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Restore default"
                  disabled={
                    !canUpdate ||
                    saving ||
                    (draft.palette === null && draft.geometry === null && draft.variation === 0)
                  }
                  onClick={handleRestoreDefault}
                  className="size-8 min-h-0 p-0"
                >
                  <Icon name="recovery" size={14} />
                </Button>
              </Tooltip>
            </div>
          </div>

          {/* Geometry family visual selection grid */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[var(--foreground)]">Geometry</span>
            <div
              role="radiogroup"
              aria-label="Workspace geometry families"
              className="grid grid-cols-2 gap-1.5 min-[360px]:grid-cols-5"
            >
              {WORKSPACE_GEOMETRIES.map((geo) => {
                const isSelected = activeGeometry === geo.id;
                return (
                  <button
                    key={geo.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    aria-label={geo.label}
                    disabled={!canUpdate || saving}
                    onClick={() => setDraft((prev) => ({ ...prev, geometry: geo.id }))}
                    className={cn(
                      'relative flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-[12px] border p-1.5 transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:pointer-events-none disabled:opacity-50',
                      isSelected
                        ? 'border-[var(--foreground)] bg-[var(--surface-elevated)]'
                        : 'border-[var(--border)] bg-[var(--card)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]',
                    )}
                  >
                    <WorkspaceAvatar
                      name={geo.label}
                      seed={previewSeed}
                      palette={activePalette}
                      geometry={geo.id}
                      variant="generated"
                      size="default"
                      className="size-8 rounded-[8px]"
                    />
                    <span className="max-w-full truncate text-[0.625rem] font-medium text-[var(--foreground)] sm:text-[0.6875rem]">
                      {geo.label}
                    </span>
                    {isSelected ? (
                      <span
                        aria-hidden="true"
                        className="absolute top-1 right-1 grid size-3.5 place-items-center rounded-full bg-[var(--foreground)] text-[var(--background)]"
                      >
                        <Icon name="check" size={9} strokeWidth={3} />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Compact tightly spaced gradient palette grid */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[var(--foreground)]">Palette</span>
            <div
              role="radiogroup"
              aria-label="Workspace gradient palettes"
              className="flex flex-wrap gap-1.5 sm:grid sm:grid-cols-[repeat(13,minmax(0,1fr))] sm:gap-1"
            >
              {AVATAR_PALETTES.map((item) => {
                const isSelected = activePalette === item.id;
                return (
                  <Tooltip key={item.id} content={item.label}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      aria-label={item.label}
                      disabled={!canUpdate || saving}
                      onClick={() => setDraft((prev) => ({ ...prev, palette: item.id }))}
                      style={getAvatarGradientStyle(`ws:${previewSeed}`, item.id)}
                      className={cn(
                        'relative grid size-7 cursor-pointer place-items-center rounded-full border transition-transform duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:pointer-events-none disabled:opacity-50 motion-safe:hover:scale-105',
                        isSelected
                          ? 'border-[var(--foreground)] ring-2 ring-[var(--foreground)] ring-offset-1 ring-offset-[var(--popover)]'
                          : 'border-white/20',
                      )}
                    >
                      {isSelected ? (
                        <Icon
                          name="check"
                          size={12}
                          strokeWidth={2.5}
                          className="text-white drop-shadow-[0_1px_2px_rgb(0_0_0_/_0.65)]"
                        />
                      ) : null}
                    </button>
                  </Tooltip>
                );
              })}
            </div>
          </div>

          {error ? <FieldError>{error}</FieldError> : null}

          <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
            Saved to your workspace in the cloud.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
