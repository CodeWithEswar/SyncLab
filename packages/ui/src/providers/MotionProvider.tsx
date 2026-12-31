import { MotionConfig } from 'framer-motion';
import { useLayoutEffect, type ReactNode } from 'react';

export interface MotionProviderProps {
  readonly children: ReactNode;
  /** Allows user preference to force reduced motion on top of OS settings. */
  readonly reducedMotion?: 'user' | 'always' | 'never';
}

/**
 * Configures Framer Motion globally to respect OS `prefers-reduced-motion`
 * and optional explicit user accessibility overrides.
 */
export function MotionProvider({ children, reducedMotion = 'user' }: MotionProviderProps) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (reducedMotion !== 'always') return;
    root.dataset['motion'] = 'reduce';
    return () => {
      delete root.dataset['motion'];
    };
  }, [reducedMotion]);
  return <MotionConfig reducedMotion={reducedMotion}>{children}</MotionConfig>;
}
