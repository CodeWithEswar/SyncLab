import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  applyDocumentTheme,
  persistTheme,
  readStoredTheme,
  resolveTheme,
  type ResolvedTheme,
  type ThemeMode,
} from '../foundations/themes/index.js';

export interface ThemeContextValue {
  readonly mode: ThemeMode;
  readonly resolvedTheme: ResolvedTheme;
  readonly setMode: (next: ThemeMode) => void;
  readonly cycleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export interface ThemeProviderProps {
  readonly children: ReactNode;
  readonly defaultMode?: ThemeMode;
}

/**
 * Single authoritative Graphite theme provider supporting dark, light, and
 * system modes with safe persistence and live OS preference updates.
 */
export function ThemeProvider({ children, defaultMode }: ThemeProviderProps) {
  const [mode, setModeState] = useState<ThemeMode>(() => defaultMode ?? readStoredTheme());
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
    resolveTheme(defaultMode ?? readStoredTheme()),
  );

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    const resolved = resolveTheme(next);
    setResolvedTheme(resolved);
    persistTheme(next);
    applyDocumentTheme(resolved);
  }, []);

  const cycleMode = useCallback(() => {
    setModeState((current) => {
      const next: ThemeMode =
        current === 'dark' ? 'light' : current === 'light' ? 'system' : 'dark';
      const resolved = resolveTheme(next);
      setResolvedTheme(resolved);
      persistTheme(next);
      applyDocumentTheme(resolved);
      return next;
    });
  }, []);

  useEffect(() => {
    const resolved = resolveTheme(mode);
    setResolvedTheme(resolved);
    applyDocumentTheme(resolved);

    if (mode !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return undefined;
    }

    const media = window.matchMedia('(prefers-color-scheme: light)');
    const handleChange = () => {
      const nextResolved = media.matches ? 'light' : 'dark';
      setResolvedTheme(nextResolved);
      applyDocumentTheme(nextResolved);
    };
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, [mode]);

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, resolvedTheme, setMode, cycleMode }),
    [mode, resolvedTheme, setMode, cycleMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider.');
  }
  return context;
}
