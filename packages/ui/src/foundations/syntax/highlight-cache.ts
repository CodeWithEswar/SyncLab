export interface HighlightToken {
  readonly content: string;
  readonly color?: string;
  readonly fontStyle?: number;
}

export type HighlightLine = readonly HighlightToken[];

/**
 * Bounded LRU cache for tokenized syntax output (CODE-017).
 * Prevents unbounded memory growth when browsing large documentation or logs.
 */
export class BoundedHighlightCache {
  private readonly entries = new Map<string, readonly HighlightLine[]>();
  private readonly maxEntries: number;
  private readonly maxSourceChars: number;

  constructor(maxEntries = 128, maxSourceChars = 40_000) {
    this.maxEntries = maxEntries;
    this.maxSourceChars = maxSourceChars;
  }

  buildKey(theme: string, language: string, code: string): string | null {
    if (code.length > this.maxSourceChars) return null;
    // Stable FNV-1a 32-bit digest paired with length and metadata to avoid storing raw source keys.
    let hash = 0x811c9dc5;
    for (let i = 0; i < code.length; i += 1) {
      hash ^= code.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return `${theme}::${language}::${code.length}::${(hash >>> 0).toString(16)}`;
  }

  get(key: string): readonly HighlightLine[] | undefined {
    const value = this.entries.get(key);
    if (!value) return undefined;
    // Refresh recency (LRU)
    this.entries.delete(key);
    this.entries.set(key, value);
    return value;
  }

  set(key: string, lines: readonly HighlightLine[]): void {
    if (this.entries.has(key)) {
      this.entries.delete(key);
    } else if (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, lines);
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }
}
