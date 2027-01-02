export type ShortcutCategory =
  | 'Global navigation'
  | 'Sidebar & App Shell'
  | 'Overlays & menus'
  | 'Network Playground'
  | 'Video player'
  | 'Accessibility';

export interface ShortcutDefinition {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly macKeys: readonly string[];
  readonly otherKeys: readonly string[];
  readonly scope: 'Global' | 'Overlay' | 'Menu' | 'Canvas' | 'Video' | 'Accessibility';
  readonly category: ShortcutCategory;
  readonly context: string;
}

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /mac/i.test(navigator.platform || navigator.userAgent);
}

/**
 * Single source of truth for verified keyboard shortcuts in SyncLab.
 * Every binding maps directly to real event handlers:
 * - Global shell: apps/web/src/hooks/useKeyboardShortcuts.ts
 * - Docs search: apps/web/src/features/docs/DocsLayout.tsx
 * - Network Playground canvas: apps/web/src/features/playground/Canvas.tsx
 * - Case Studies video player: apps/web/src/features/case-studies/CaseStudyVideoPlayer.tsx
 * - Native & Radix accessible primitives
 */
export const KEYBOARD_SHORTCUTS: readonly ShortcutDefinition[] = [
  {
    id: 'command-palette',
    label: 'Open command palette',
    description: 'Search navigation routes, appearance controls, and available actions.',
    macKeys: ['⌘', 'K'],
    otherKeys: ['Ctrl', 'K'],
    scope: 'Global',
    category: 'Global navigation',
    context: 'App Shell & Docs search',
  },
  {
    id: 'toggle-sidebar',
    label: 'Toggle sidebar',
    description: 'Collapse or expand the desktop navigation rail. Yields inside editable inputs.',
    macKeys: ['⌘', 'B'],
    otherKeys: ['Ctrl', 'B'],
    scope: 'Global',
    category: 'Sidebar & App Shell',
    context: 'App Shell (desktop)',
  },
  {
    id: 'dismiss-overlay',
    label: 'Dismiss overlay',
    description: 'Close the active dialog, sheet, drawer, menu, popover, or command palette.',
    macKeys: ['Esc'],
    otherKeys: ['Esc'],
    scope: 'Overlay',
    category: 'Overlays & menus',
    context: 'Dialogs, sheets & menus',
  },
  {
    id: 'navigate-items',
    label: 'Navigate items',
    description: 'Move focus across command palette results, tabs, select lists, and menus.',
    macKeys: ['↑', '↓'],
    otherKeys: ['↑', '↓'],
    scope: 'Menu',
    category: 'Overlays & menus',
    context: 'Menus, lists & tabs',
  },
  {
    id: 'focus-forward',
    label: 'Move focus forward',
    description: 'Advance keyboard focus to the next interactive control.',
    macKeys: ['Tab'],
    otherKeys: ['Tab'],
    scope: 'Accessibility',
    category: 'Accessibility',
    context: 'Application-wide',
  },
  {
    id: 'focus-backward',
    label: 'Move focus backward',
    description: 'Return keyboard focus to the previous interactive control.',
    macKeys: ['Shift', 'Tab'],
    otherKeys: ['Shift', 'Tab'],
    scope: 'Accessibility',
    category: 'Accessibility',
    context: 'Application-wide',
  },
  {
    id: 'activate-control',
    label: 'Activate focused control',
    description: 'Trigger the currently focused button, link, checkbox, or menu item.',
    macKeys: ['Enter'],
    otherKeys: ['Enter'],
    scope: 'Accessibility',
    category: 'Accessibility',
    context: 'Buttons, links & menus',
  },
  {
    id: 'canvas-select-tool',
    label: 'Select tool',
    description: 'Switch the topology canvas back to pointer selection mode.',
    macKeys: ['V'],
    otherKeys: ['V'],
    scope: 'Canvas',
    category: 'Network Playground',
    context: 'Network Playground canvas',
  },
  {
    id: 'canvas-pan-tool',
    label: 'Pan tool',
    description: 'Switch the topology canvas to hand/pan navigation mode.',
    macKeys: ['H'],
    otherKeys: ['H'],
    scope: 'Canvas',
    category: 'Network Playground',
    context: 'Network Playground canvas',
  },
  {
    id: 'canvas-temp-pan',
    label: 'Temporary pan',
    description: 'Hold Space to temporarily pan around the topology canvas.',
    macKeys: ['Space'],
    otherKeys: ['Space'],
    scope: 'Canvas',
    category: 'Network Playground',
    context: 'Network Playground canvas',
  },
  {
    id: 'canvas-zoom-in',
    label: 'Zoom in',
    description: 'Increase topology canvas zoom level.',
    macKeys: ['+'],
    otherKeys: ['+'],
    scope: 'Canvas',
    category: 'Network Playground',
    context: 'Network Playground canvas',
  },
  {
    id: 'canvas-zoom-out',
    label: 'Zoom out',
    description: 'Decrease topology canvas zoom level.',
    macKeys: ['-'],
    otherKeys: ['-'],
    scope: 'Canvas',
    category: 'Network Playground',
    context: 'Network Playground canvas',
  },
  {
    id: 'canvas-fit',
    label: 'Fit topology to view',
    description: 'Frame all topology nodes inside the visible canvas viewport.',
    macKeys: ['Shift', '1'],
    otherKeys: ['Shift', '1'],
    scope: 'Canvas',
    category: 'Network Playground',
    context: 'Network Playground canvas',
  },
  {
    id: 'canvas-focus-selection',
    label: 'Focus selected nodes',
    description: 'Center the viewport on the currently selected canvas node(s).',
    macKeys: ['Shift', '2'],
    otherKeys: ['Shift', '2'],
    scope: 'Canvas',
    category: 'Network Playground',
    context: 'Network Playground canvas',
  },
  {
    id: 'canvas-undo',
    label: 'Undo canvas change',
    description: 'Undo the latest topology layout change when canvas is unlocked.',
    macKeys: ['⌘', 'Z'],
    otherKeys: ['Ctrl', 'Z'],
    scope: 'Canvas',
    category: 'Network Playground',
    context: 'Network Playground canvas',
  },
  {
    id: 'canvas-redo',
    label: 'Redo canvas change',
    description: 'Redo a previously undone topology layout change when unlocked.',
    macKeys: ['⌘', 'Shift', 'Z'],
    otherKeys: ['Ctrl', 'Shift', 'Z'],
    scope: 'Canvas',
    category: 'Network Playground',
    context: 'Network Playground canvas',
  },
  {
    id: 'canvas-help',
    label: 'Canvas shortcut help',
    description: 'Open the Network Playground keyboard shortcut helper.',
    macKeys: ['?'],
    otherKeys: ['?'],
    scope: 'Canvas',
    category: 'Network Playground',
    context: 'Network Playground canvas',
  },
  {
    id: 'video-play-pause',
    label: 'Play or pause video',
    description: 'Toggle playback of the active Case Studies recording.',
    macKeys: ['Space', 'K'],
    otherKeys: ['Space', 'K'],
    scope: 'Video',
    category: 'Video player',
    context: 'Case Studies player',
  },
  {
    id: 'video-seek-back',
    label: 'Seek backward 5s',
    description: 'Jump backward 5 seconds in the active video.',
    macKeys: ['←'],
    otherKeys: ['←'],
    scope: 'Video',
    category: 'Video player',
    context: 'Case Studies player',
  },
  {
    id: 'video-seek-forward',
    label: 'Seek forward 5s',
    description: 'Jump forward 5 seconds in the active video.',
    macKeys: ['→'],
    otherKeys: ['→'],
    scope: 'Video',
    category: 'Video player',
    context: 'Case Studies player',
  },
  {
    id: 'video-mute',
    label: 'Mute or unmute audio',
    description: 'Toggle audio mute on the active recording.',
    macKeys: ['M'],
    otherKeys: ['M'],
    scope: 'Video',
    category: 'Video player',
    context: 'Case Studies player',
  },
  {
    id: 'video-fullscreen',
    label: 'Toggle fullscreen',
    description: 'Enter or exit fullscreen mode in the video player.',
    macKeys: ['F'],
    otherKeys: ['F'],
    scope: 'Video',
    category: 'Video player',
    context: 'Case Studies player',
  },
  {
    id: 'video-captions',
    label: 'Toggle captions',
    description: 'Show or hide WebVTT captions when available.',
    macKeys: ['C'],
    otherKeys: ['C'],
    scope: 'Video',
    category: 'Video player',
    context: 'Case Studies player',
  },
];

export const SHORTCUT_CATEGORIES: readonly ShortcutCategory[] = [
  'Global navigation',
  'Sidebar & App Shell',
  'Overlays & menus',
  'Network Playground',
  'Video player',
  'Accessibility',
];

export function formatShortcutKeys(
  shortcut: ShortcutDefinition,
  mac = isMacPlatform(),
): readonly string[] {
  return mac ? shortcut.macKeys : shortcut.otherKeys;
}
