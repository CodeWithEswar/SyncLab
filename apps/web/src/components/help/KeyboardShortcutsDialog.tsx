import { Dialog, DialogContent, Kbd, ScrollArea } from '@synclab/ui';
import { KEYBOARD_SHORTCUTS, formatShortcutKeys } from '../../app/registry/shortcuts';

export interface KeyboardShortcutsDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

export function KeyboardShortcutsDialog({ open, onOpenChange }: KeyboardShortcutsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Keyboard Shortcuts"
        description="Available shortcuts in the current Phase 03 application shell. Editing fields remain unaffected."
      >
        <ScrollArea className="max-h-80">
          <div className="divide-y divide-[var(--border)]">
            {KEYBOARD_SHORTCUTS.map((shortcut) => (
              <div
                key={shortcut.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--foreground)]">{shortcut.label}</p>
                  <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                    {shortcut.description}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {formatShortcutKeys(shortcut).map((key) => (
                    <Kbd key={key}>{key}</Kbd>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
