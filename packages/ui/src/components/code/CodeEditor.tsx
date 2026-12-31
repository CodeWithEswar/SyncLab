import { useEffect, useRef, useState } from 'react';
import type * as Monaco from 'monaco-editor';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard.js';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../overlays/index.js';
import { CopyCodeButton } from './CopyCodeButton.js';
import { defineGraphiteThemes } from '../../foundations/syntax/editor-theme.js';
import { CodeBlock } from './CodeBlock.js';

export interface CodeEditorProps {
  readonly value: string;
  readonly onChange?: (value: string) => void;
  readonly language?: string;
  readonly filename?: string;
  readonly height?: number;
  readonly readOnly?: boolean;
  readonly minimap?: boolean;
  readonly wordWrap?: boolean;
  readonly className?: string;
}

/**
 * Lazy-loaded Monaco Editor wrapper strictly reserved for editable code experiences (CODE-004, CODE-009, CODE-016).
 * Never executes edited code. Disposes editor instance, models, and listeners cleanly on unmount.
 */
export function CodeEditor({
  value,
  onChange,
  language = 'typescript',
  filename = 'editor.ts',
  height = 280,
  readOnly = false,
  minimap = false,
  wordWrap = false,
  className,
}: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const { copy } = useCopyToClipboard();

  useEffect(() => {
    let cancelled = false;
    let model: Monaco.editor.ITextModel | null = null;
    let subscription: Monaco.IDisposable | null = null;
    let observer: ResizeObserver | null = null;

    async function mount() {
      try {
        const { editorEnvironment } = await import('./editor-workers.js');
        globalThis.MonacoEnvironment ??= editorEnvironment;
        const monaco = await import('monaco-editor');
        if (cancelled || !containerRef.current) return;

        defineGraphiteThemes(monaco);

        model = monaco.editor.createModel(value, language);

        const editor = monaco.editor.create(containerRef.current, {
          model,
          theme: 'synclab-graphite-dark',
          readOnly,
          minimap: { enabled: minimap },
          wordWrap: wordWrap ? 'on' : 'off',
          automaticLayout: false,
          fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace",
          fontSize: 13,
          lineHeight: 22,
          tabSize: 2,
          scrollBeyondLastLine: false,
          padding: { top: 12, bottom: 12 },
        });
        editorRef.current = editor;

        subscription = editor.onDidChangeModelContent(() => {
          onChangeRef.current?.(editor.getValue());
        });

        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(() => {
            editor.layout();
          });
          observer.observe(containerRef.current);
        }

        setLoadState('ready');
      } catch {
        if (!cancelled) setLoadState('error');
      }
    }

    if (!readOnly) void mount();

    return () => {
      cancelled = true;
      observer?.disconnect();
      subscription?.dispose();
      editorRef.current?.dispose();
      editorRef.current = null;
      model?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, readOnly, minimap, wordWrap]);

  useEffect(() => {
    const editor = editorRef.current;
    if (editor && editor.getValue() !== value) {
      editor.setValue(value);
    }
  }, [value]);

  if (readOnly)
    return (
      <CodeBlock
        code={value}
        language={language}
        filename={filename}
        maxHeight={height}
        defaultWrap={wordWrap}
        showLineNumbers
        className={className ?? ''}
      />
    );
  return (
    <div
      data-ui-code="dark"
      className={cn(
        'min-w-0 max-w-full overflow-hidden rounded-[var(--radius-code-block)] border border-[var(--code-border)] bg-[var(--code-background)]',
        className,
      )}
    >
      <div className="flex h-11 min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-[var(--code-border)] bg-[var(--code-header)] px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Icon name="edit" size={14} className="shrink-0 text-[var(--code-line-number)]" />
          <span className="truncate font-mono text-xs font-medium text-[var(--code-foreground)]">
            {filename}
          </span>
        </div>
        <div className="hidden shrink-0 items-center gap-2 lg:flex">
          <span className="font-mono text-[0.6875rem] whitespace-nowrap text-[var(--code-line-number)]">
            {readOnly ? 'read-only' : 'editable'} · Monaco
          </span>
          <CopyCodeButton value={value} compact />
        </div>
        <div className="shrink-0 lg:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Editor actions"
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
              >
                <Icon name="more" size={16} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[10rem]">
              <DropdownMenuItem onSelect={() => void copy(value)}>
                <Icon name="copy" size={14} className="text-[var(--foreground-muted)]" />
                <span>Copy code</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div style={{ height: `${height}px` }} className="relative w-full min-w-0">
        {loadState === 'loading' ? (
          <div className="flex h-full items-center justify-center font-mono text-xs text-[var(--code-line-number)]">
            Loading editor…
          </div>
        ) : null}
        {loadState === 'error' ? (
          <textarea
            value={value}
            readOnly={readOnly}
            onChange={(event) => onChange?.(event.target.value)}
            aria-label={filename}
            className="scrollbar-premium h-full w-full resize-none bg-[var(--code-background)] p-3 font-mono text-xs leading-relaxed text-[var(--code-foreground)] focus:outline-none"
          />
        ) : (
          <div ref={containerRef} className="h-full w-full" />
        )}
      </div>
    </div>
  );
}
