import { createHighlighterCore, type HighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import { BoundedHighlightCache, type HighlightLine } from './highlight-cache.js';
import { SHIKI_LANG_LOADERS, resolveLanguage } from './language-registry.js';
import { SYNCLAB_GRAPHITE_DARK, SYNCLAB_GRAPHITE_LIGHT } from './themes.js';

export const HIGHLIGHT_MAX_CHARS = 24_000;
export const HIGHLIGHT_MAX_LINES = 1_500;

export type SyntaxThemeName = 'dark' | 'light';

const cache = new BoundedHighlightCache(128, HIGHLIGHT_MAX_CHARS);
const loadedLangs = new Set<string>();
const pendingLangLoads = new Map<string, Promise<void>>();
let highlighterPromise: Promise<HighlighterCore> | null = null;

function toThemeId(theme: SyntaxThemeName): string {
  return theme === 'light' ? 'synclab-graphite-light' : 'synclab-graphite-dark';
}

export function buildPlainTokenLines(code: string): readonly HighlightLine[] {
  return code.split(/\r?\n/).map((line) => [{ content: line }]);
}

/**
 * Lazy, deduplicated Shiki core initializer using the pure JS regex engine
 * (no WASM asset required, no repeated per-block initialization — CODE-001, CODE-003, CODE-009).
 */
async function getSharedHighlighter(): Promise<HighlighterCore> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighterCore({
      themes: [SYNCLAB_GRAPHITE_DARK, SYNCLAB_GRAPHITE_LIGHT],
      langs: [],
      engine: createJavaScriptRegexEngine(),
    });
  }
  return highlighterPromise;
}

async function ensureLanguageLoaded(
  highlighter: HighlighterCore,
  shikiLang: string,
): Promise<boolean> {
  if (loadedLangs.has(shikiLang)) return true;
  const loader = SHIKI_LANG_LOADERS[shikiLang];
  if (!loader) return false;

  const existing = pendingLangLoads.get(shikiLang);
  if (existing) {
    await existing;
    return loadedLangs.has(shikiLang);
  }

  const task = (async () => {
    const mod = await loader();
    await highlighter.loadLanguage(mod.default);
    loadedLangs.add(shikiLang);
  })();
  pendingLangLoads.set(shikiLang, task);

  try {
    await task;
    return true;
  } catch {
    return false;
  } finally {
    pendingLangLoads.delete(shikiLang);
  }
}

export interface TokenizeResult {
  readonly lines: readonly HighlightLine[];
  readonly fallback: boolean;
  readonly cached: boolean;
  readonly durationMs: number;
}

/**
 * Safely tokenizes code into structured React-renderable token arrays.
 * NEVER produces raw HTML strings (eliminates XSS/HTML injection by construction).
 */
export async function tokenizeCode(
  code: string,
  language: string | undefined,
  theme: SyntaxThemeName,
): Promise<TokenizeResult> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const meta = resolveLanguage(language);
  const lineCount = code.split(/\r?\n/).length;

  if (!meta.shikiLang || code.length > HIGHLIGHT_MAX_CHARS || lineCount > HIGHLIGHT_MAX_LINES) {
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      lines: buildPlainTokenLines(code),
      fallback: true,
      cached: false,
      durationMs: end - start,
    };
  }

  const themeId = toThemeId(theme);
  const cacheKey = cache.buildKey(themeId, meta.shikiLang, code);
  if (cacheKey) {
    const hit = cache.get(cacheKey);
    if (hit) {
      const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
      return { lines: hit, fallback: false, cached: true, durationMs: end - start };
    }
  }

  try {
    const highlighter = await getSharedHighlighter();
    const ok = await ensureLanguageLoaded(highlighter, meta.shikiLang);
    if (!ok) {
      const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
      return {
        lines: buildPlainTokenLines(code),
        fallback: true,
        cached: false,
        durationMs: end - start,
      };
    }

    const result = highlighter.codeToTokens(code, {
      lang: meta.shikiLang,
      theme: themeId,
    });

    const lines: HighlightLine[] = result.tokens.map((line) =>
      line.map((tok) => ({
        content: tok.content,
        ...(tok.color !== undefined ? { color: tok.color } : {}),
        ...(tok.fontStyle !== undefined ? { fontStyle: tok.fontStyle } : {}),
      })),
    );

    if (cacheKey) cache.set(cacheKey, lines);
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return { lines, fallback: false, cached: false, durationMs: end - start };
  } catch {
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      lines: buildPlainTokenLines(code),
      fallback: true,
      cached: false,
      durationMs: end - start,
    };
  }
}

export function clearHighlightCache(): void {
  cache.clear();
}

export function getHighlightCacheSize(): number {
  return cache.size;
}
