import { useEffect, useRef, useState } from 'react';
import type * as Monaco from 'monaco-editor';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { CopyCodeButton } from './CopyCodeButton.js';
import { useCodeTheme } from './useCodeTheme.js';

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

let themesDefined = false;

function defineGraphiteThemes(monaco: typeof Monaco) {
  if (themesDefined) return;
  monaco.editor.defineTheme('synclab-graphite-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '8b949e', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'c792ea' },
      { token: 'string', foreground: 'a5d6a7' },
      { token: 'number', foreground: 'f78c6c' },
      { token: 'identifier', foreground: 'e2c08d' },
      { token: 'type', foreground: 'e2c08d' },
      { token: 'operator', foreground: '89ddff' },
    ],
    colors: {
      'editor.background': '#0d0d10',
      'editor.foreground': '#d4d4d8',
      'editorLineNumber.foreground': '#71717a',
      'editorLineNumber.activeForeground': '#fafafa',
      'editor.selectionBackground': '#272f45',
      'editor.lineHighlightBackground': '#1c2029',
    },
  });

  monaco.editor.defineTheme('synclab-graphite-light', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '5c6470', fontStyle: 'italic' },
      { token: 'keyword', foreground: '7c3aed' },
      { token: 'string', foreground: '166534' },
      { token: 'number', foreground: 'b45309' },
      { token: 'identifier', foreground: '92400e' },
      { token: 'type', foreground: '92400e' },
      { token: 'operator', foreground: '0369a1' },
    ],
    colors: {
      'editor.background': '#f8f8fa',
      'editor.foreground': '#18181b',
      'editorLineNumber.foreground': '#71717a',
      'editorLineNumber.activeForeground': '#09090b',
      'editor.selectionBackground': '#dbeafe',
      'editor.lineHighlightBackground': '#eef2ff',
    },
  });
  themesDefined = true;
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
  const theme = useCodeTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof Monaco | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    let model: Monaco.editor.ITextModel | null = null;
    let subscription: Monaco.IDisposable | null = null;
    let observer: ResizeObserver | null = null;

    async function mount() {
      try {
        const monaco = await import('monaco-editor');
        if (cancelled || !containerRef.current) return;

        defineGraphiteThemes(monaco);
        monacoRef.current = monaco;
        model = monaco.editor.createModel(value, language);

        const editor = monaco.editor.create(containerRef.current, {
          model,
          theme: theme === 'light' ? 'synclab-graphite-light' : 'synclab-graphite-dark',
          readOnly,
          minimap: { enabled: minimap },
          wordWrap: wordWrap ? 'on' : 'off',
          automaticLayout: false,
          fontFamily: "'Geist Mono Variable', 'Geist Mono', ui-monospace, monospace",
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

    void mount();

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
    if (monacoRef.current) {
      monacoRef.current.editor.setTheme(
        theme === 'light' ? 'synclab-graphite-light' : 'synclab-graphite-dark',
      );
    }
  }, [theme]);

  useEffect(() => {
    const editor = editorRef.current;
    if (editor && editor.getValue() !== value) {
      editor.setValue(value);
    }
  }, [value]);

  return (
    <div
      className={cn(
        'min-w-0 max-w-full overflow-hidden rounded-[var(--radius-lg)] border border-[var(--code-border)] bg-[var(--code-background)]',
        className,
      )}
    >
      <div className="flex h-10 items-center justify-between gap-2 border-b border-[var(--code-border)] bg-[var(--code-header)] px-3">
        <div className="flex min-w-0 items-center gap-2">
          <Icon name="edit" size={14} className="text-[var(--foreground-muted)]" />
          <span className="truncate font-mono text-xs font-medium text-[var(--foreground)]">
            {filename}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
            {readOnly ? 'read-only' : 'editable'} · Monaco
          </span>
          <CopyCodeButton value={value} compact />
        </div>
      </div>

      <div style={{ height: `${height}px` }} className="relative w-full min-w-0">
        {loadState === 'loading' ? (
          <div className="flex h-full items-center justify-center font-mono text-xs text-[var(--foreground-muted)]">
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
