export { SYNCLAB_GRAPHITE_DARK, SYNCLAB_GRAPHITE_LIGHT } from './themes.js';
export {
  LANGUAGE_REGISTRY,
  resolveLanguage,
  type CanonicalLanguage,
  type LanguageMeta,
} from './language-registry.js';
export {
  BoundedHighlightCache,
  type HighlightLine,
  type HighlightToken,
} from './highlight-cache.js';
export {
  HIGHLIGHT_MAX_CHARS,
  HIGHLIGHT_MAX_LINES,
  buildPlainTokenLines,
  clearHighlightCache,
  getHighlightCacheSize,
  tokenizeCode,
  type SyntaxThemeName,
  type TokenizeResult,
} from './highlighter.js';
export {
  computeLineDiff,
  type DiffComputation,
  type DiffLineKind,
  type DiffLineRow,
} from './diff.js';
export {
  REDACTED_MARKER,
  isSensitiveKey,
  isSensitiveStringValue,
  redactSensitiveValue,
  sanitizeDownloadFilename,
  stripAnsi,
  toJsonPointer,
} from './sanitize.js';
