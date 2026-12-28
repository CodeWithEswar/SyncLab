import { useEffect, useState } from 'react';
import type { SyntaxThemeName } from '../../foundations/syntax/highlighter.js';

function readDomTheme(): SyntaxThemeName {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

/**
 * Observes SyncLab's authoritative `data-theme` attribute so code & editor components
 * stay synchronized with `ThemeProvider` without introducing a second theme context (CODE-002).
 */
export function useCodeTheme(override?: SyntaxThemeName): SyntaxThemeName {
  const [domTheme, setDomTheme] = useState<SyntaxThemeName>(readDomTheme);

  useEffect(() => {
    if (override || typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
      return undefined;
    }
    setDomTheme(readDomTheme());
    const observer = new MutationObserver(() => {
      setDomTheme(readDomTheme());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, [override]);

  return override ?? domTheme;
}
