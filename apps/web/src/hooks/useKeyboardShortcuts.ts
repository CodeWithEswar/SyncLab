import { useEffect } from 'react';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

export interface GlobalShortcutHandlers {
  readonly onToggleCommandPalette: () => void;
  readonly onToggleSidebar: () => void;
}

/**
 * Registers a single global keyboard listener for verified SyncLab shortcuts.
 * Skips IME composition, key repeats, and editable controls so typing inside
 * forms, search inputs, or editors is never hijacked.
 */
export function useKeyboardShortcuts({
  onToggleCommandPalette,
  onToggleSidebar,
}: GlobalShortcutHandlers): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.repeat) return;
      const hasPrimaryModifier = event.ctrlKey || event.metaKey;
      if (!hasPrimaryModifier || event.altKey || event.shiftKey) return;

      const key = event.key.toLowerCase();
      if (key === 'k') {
        event.preventDefault();
        onToggleCommandPalette();
        return;
      }

      if (key === 'b' && !isEditableTarget(event.target)) {
        event.preventDefault();
        onToggleSidebar();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onToggleCommandPalette, onToggleSidebar]);
}
