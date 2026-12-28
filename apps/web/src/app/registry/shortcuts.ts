export interface ShortcutDefinition {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly macKeys: readonly string[];
  readonly otherKeys: readonly string[];
  readonly scope: 'Global' | 'Overlay' | 'Menu';
}

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /mac/i.test(navigator.platform || navigator.userAgent);
}

export const KEYBOARD_SHORTCUTS: readonly ShortcutDefinition[] = [
  {
    id: 'command-palette',
    label: 'Open command palette',
    description: 'Search navigation routes, appearance controls, and available actions.',
    macKeys: ['⌘', 'K'],
    otherKeys: ['Ctrl', 'K'],
    scope: 'Global',
  },
  {
    id: 'toggle-sidebar',
    label: 'Toggle sidebar',
    description: 'Collapse or expand the desktop navigation rail.',
    macKeys: ['⌘', 'B'],
    otherKeys: ['Ctrl', 'B'],
    scope: 'Global',
  },
  {
    id: 'dismiss-overlay',
    label: 'Dismiss overlay',
    description: 'Close the active dialog, drawer, menu, or command palette.',
    macKeys: ['Esc'],
    otherKeys: ['Esc'],
    scope: 'Overlay',
  },
  {
    id: 'navigate-items',
    label: 'Navigate items',
    description: 'Move focus across command palette results, tabs, and menus.',
    macKeys: ['↑', '↓'],
    otherKeys: ['↑', '↓'],
    scope: 'Menu',
  },
];

export function formatShortcutKeys(
  shortcut: ShortcutDefinition,
  mac = isMacPlatform(),
): readonly string[] {
  return mac ? shortcut.macKeys : shortcut.otherKeys;
}
