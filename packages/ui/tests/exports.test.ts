import { describe, expect, it } from 'vitest';
import * as UI from '../src/index.js';

describe('@synclab/ui public runtime exports', () => {
  it('exports ThemeSwitcher and core theme primitives from the public barrel', () => {
    expect(typeof UI.ThemeSwitcher).toBe('function');
    expect(typeof UI.ThemeProvider).toBe('function');
    expect(typeof UI.useTheme).toBe('function');
    expect(typeof UI.applyDocumentTheme).toBe('function');
    expect(typeof UI.readStoredTheme).toBe('function');
    expect(typeof UI.resolveTheme).toBe('function');
  });

  it('exports all Phase 40-R5 system-state components and illustration helpers', () => {
    const requiredFunctions = [
      'ErrorState',
      'EmptyState',
      'LoadingState',
      'Tooltip',
      'CodeBlock',
      'JsonViewer',
      'SystemState',
      'SystemStateActions',
      'ErrorDetails',
      'SystemErrorState',
      'NotFoundState',
      'ForbiddenState',
      'OfflineState',
      'UnavailableState',
      'MaintenanceState',
      'RecoveryState',
      'ContextualEmptyState',
      'NoResultsState',
      'SystemLoadingState',
      'StartupLoader',
      'RouteSkeleton',
      'InlineLoader',
      'RefreshIndicator',
      'SystemStateIllustration',
      'useDelayedLoading',
    ] as const;

    for (const symbol of requiredFunctions) {
      expect(typeof UI[symbol], `${symbol} must be exported as a function`).toBe('function');
    }
  });
});
