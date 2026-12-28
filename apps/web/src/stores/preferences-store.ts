import { create } from 'zustand';
import { z } from 'zod';

export const PREFERENCES_STORAGE_KEY = 'synclab-preferences';
export const PREFERENCES_SCHEMA_VERSION = 1;
const MAX_RECENT_ROUTES = 5;

const persistedPreferencesSchema = z.object({
  version: z.literal(PREFERENCES_SCHEMA_VERSION),
  sidebarCollapsed: z.boolean().default(false),
  sidebarWidth: z.number().int().min(216).max(340).default(248),
  inspectorOpen: z.boolean().default(true),
  reducedMotionOverride: z.enum(['system', 'reduce']).default('system'),
  recentRouteIds: z.array(z.string().min(1).max(64)).max(MAX_RECENT_ROUTES).default([]),
  collapsedNavGroups: z.array(z.string().min(1).max(32)).max(16).default([]),
  panelLayoutVersion: z.number().int().min(1).default(1),
});

export type PersistedPreferences = z.infer<typeof persistedPreferencesSchema>;

export const DEFAULT_PREFERENCES: PersistedPreferences = {
  version: PREFERENCES_SCHEMA_VERSION,
  sidebarCollapsed: false,
  sidebarWidth: 248,
  inspectorOpen: true,
  reducedMotionOverride: 'system',
  recentRouteIds: [],
  collapsedNavGroups: [],
  panelLayoutVersion: 1,
};

/**
 * Safely reads and validates non-sensitive UI preferences from localStorage.
 * Falls back to defaults if storage is unavailable or corrupted.
 */
export function loadPersistedPreferences(): PersistedPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed: unknown = JSON.parse(raw);
    const result = persistedPreferencesSchema.safeParse(parsed);
    return result.success ? result.data : DEFAULT_PREFERENCES;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function savePersistedPreferences(next: PersistedPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-browsing errors.
  }
}

export interface PreferencesState extends PersistedPreferences {
  readonly setSidebarCollapsed: (collapsed: boolean) => void;
  readonly setSidebarWidth: (width: number) => void;
  readonly toggleSidebar: () => void;
  readonly setInspectorOpen: (open: boolean) => void;
  readonly toggleInspector: () => void;
  readonly setReducedMotionOverride: (mode: 'system' | 'reduce') => void;
  readonly recordRecentRoute: (routeId: string) => void;
  readonly toggleNavGroup: (groupId: string) => void;
  readonly resetSidebarLayout: () => void;
  readonly resetPanelLayout: () => void;
  readonly resetAllPreferences: () => void;
  readonly hydrateFromStorage: () => void;
}

function pickPersisted(state: PreferencesState): PersistedPreferences {
  return {
    version: PREFERENCES_SCHEMA_VERSION,
    sidebarCollapsed: state.sidebarCollapsed,
    sidebarWidth: state.sidebarWidth,
    inspectorOpen: state.inspectorOpen,
    reducedMotionOverride: state.reducedMotionOverride,
    recentRouteIds: state.recentRouteIds,
    collapsedNavGroups: state.collapsedNavGroups,
    panelLayoutVersion: state.panelLayoutVersion,
  };
}

/**
 * Single authoritative Zustand store for non-sensitive UI and layout preferences.
 * Never store authentication tokens, secrets, or server API responses here.
 */
export const usePreferencesStore = create<PreferencesState>((set) => ({
  ...loadPersistedPreferences(),

  setSidebarCollapsed: (collapsed) =>
    set((state) => {
      const next = { ...pickPersisted(state), sidebarCollapsed: collapsed };
      savePersistedPreferences(next);
      return next;
    }),

  setSidebarWidth: (width) =>
    set((state) => {
      const clamped = Math.max(216, Math.min(340, Math.round(width)));
      const next = { ...pickPersisted(state), sidebarWidth: clamped };
      savePersistedPreferences(next);
      return next;
    }),

  toggleSidebar: () =>
    set((state) => {
      const next = { ...pickPersisted(state), sidebarCollapsed: !state.sidebarCollapsed };
      savePersistedPreferences(next);
      return next;
    }),

  setInspectorOpen: (open) =>
    set((state) => {
      const next = { ...pickPersisted(state), inspectorOpen: open };
      savePersistedPreferences(next);
      return next;
    }),

  toggleInspector: () =>
    set((state) => {
      const next = { ...pickPersisted(state), inspectorOpen: !state.inspectorOpen };
      savePersistedPreferences(next);
      return next;
    }),

  setReducedMotionOverride: (mode) =>
    set((state) => {
      const next = { ...pickPersisted(state), reducedMotionOverride: mode };
      savePersistedPreferences(next);
      return next;
    }),

  recordRecentRoute: (routeId) =>
    set((state) => {
      const deduped = [routeId, ...state.recentRouteIds.filter((id) => id !== routeId)].slice(
        0,
        MAX_RECENT_ROUTES,
      );
      if (
        deduped.length === state.recentRouteIds.length &&
        deduped.every((id, index) => id === state.recentRouteIds[index])
      ) {
        return state;
      }
      const next = { ...pickPersisted(state), recentRouteIds: deduped };
      savePersistedPreferences(next);
      return next;
    }),

  toggleNavGroup: (groupId) =>
    set((state) => {
      const exists = state.collapsedNavGroups.includes(groupId);
      const nextGroups = exists
        ? state.collapsedNavGroups.filter((g) => g !== groupId)
        : [...state.collapsedNavGroups, groupId].slice(0, 16);
      const next = { ...pickPersisted(state), collapsedNavGroups: nextGroups };
      savePersistedPreferences(next);
      return next;
    }),

  resetSidebarLayout: () =>
    set((state) => {
      const next = {
        ...pickPersisted(state),
        sidebarCollapsed: false,
        sidebarWidth: 248,
        collapsedNavGroups: [],
      };
      savePersistedPreferences(next);
      return next;
    }),

  resetPanelLayout: () =>
    set((state) => {
      const next = {
        ...pickPersisted(state),
        inspectorOpen: true,
        panelLayoutVersion: state.panelLayoutVersion + 1,
      };
      savePersistedPreferences(next);
      return next;
    }),

  resetAllPreferences: () =>
    set((state) => {
      const next: PersistedPreferences = {
        ...DEFAULT_PREFERENCES,
        panelLayoutVersion: state.panelLayoutVersion + 1,
      };
      savePersistedPreferences(next);
      return next;
    }),

  hydrateFromStorage: () => set(() => loadPersistedPreferences()),
}));
