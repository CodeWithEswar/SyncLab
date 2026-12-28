import { useState } from 'react';
import { resolveLanguage } from '../../foundations/syntax/language-registry.js';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { CodeBlock } from './CodeBlock.js';

export interface WorkspaceFileItem {
  readonly path: string;
  readonly code: string;
  readonly language?: string;
  readonly highlightLines?: readonly number[];
}

export interface CodeWorkspaceProps {
  readonly files: readonly WorkspaceFileItem[];
  readonly title?: string;
  readonly defaultFile?: string;
  readonly maxHeight?: number;
  readonly className?: string;
}

/**
 * Multi-file technical code workspace with independent file tree scrolling,
 * active file tabs, copy active file, and expand viewer (CODE-007, CODE-018).
 */
export function CodeWorkspace({
  files,
  title = 'Workspace',
  defaultFile,
  maxHeight = 360,
  className,
}: CodeWorkspaceProps) {
  const [activePath, setActivePath] = useState(defaultFile ?? files[0]?.path ?? '');
  const activeFile = files.find((f) => f.path === activePath) ?? files[0];

  if (!activeFile) return null;

  return (
    <div
      className={cn(
        'min-w-0 max-w-full overflow-hidden rounded-[var(--radius-lg)] border border-[var(--code-border)] bg-[var(--code-background)]',
        className,
      )}
    >
      <div className="flex h-10 items-center justify-between gap-2 border-b border-[var(--code-border)] bg-[var(--code-header)] px-3">
        <div className="flex min-w-0 items-center gap-2">
          <Icon name="folder" size={14} className="text-[var(--foreground-muted)]" />
          <span className="truncate font-mono text-xs font-medium text-[var(--foreground)]">
            {title}
          </span>
        </div>
        <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
          {files.length} files
        </span>
      </div>

      <div className="grid min-w-0 md:grid-cols-[13rem_minmax(0,1fr)]">
        {/* Independent scrollable file tree */}
        <aside
          aria-label="Workspace files"
          className="scrollbar-premium max-h-40 overflow-auto border-b border-[var(--code-border)] bg-[var(--sidebar)] p-2 md:max-h-none md:border-r md:border-b-0"
        >
          <ul className="space-y-0.5">
            {files.map((file) => {
              const meta = resolveLanguage(file.language);
              const isActive = file.path === activeFile.path;
              return (
                <li key={file.path}>
                  <button
                    type="button"
                    onClick={() => setActivePath(file.path)}
                    aria-current={isActive ? 'true' : undefined}
                    className={cn(
                      'flex w-full min-w-0 items-center gap-2 rounded-[var(--radius-xs)] px-2 py-1.5 text-left font-mono text-xs transition-colors',
                      isActive
                        ? 'bg-[var(--surface-elevated)] text-[var(--foreground)]'
                        : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                    )}
                  >
                    <Icon name={meta.icon} size={12} />
                    <span className="truncate">{file.path}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* Active file tabs + code viewer */}
        <div className="min-w-0">
          <div className="scrollbar-horizontal flex h-9 items-center border-b border-[var(--code-border)] bg-[var(--code-header)]/70">
            {files.map((file) => {
              const isActive = file.path === activeFile.path;
              const name = file.path.split('/').pop() ?? file.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setActivePath(file.path)}
                  className={cn(
                    'flex h-full shrink-0 items-center gap-1.5 border-r border-[var(--code-border)] px-3 font-mono text-[0.6875rem] transition-colors',
                    isActive
                      ? 'bg-[var(--code-background)] text-[var(--foreground)]'
                      : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
                  )}
                >
                  {name}
                </button>
              );
            })}
          </div>
          <CodeBlock
            code={activeFile.code}
            filename={activeFile.path}
            showLineNumbers
            allowCopy
            allowExpand
            allowWrapToggle
            maxHeight={maxHeight}
            className="rounded-none border-0"
            {...(activeFile.language !== undefined ? { language: activeFile.language } : {})}
            {...(activeFile.highlightLines !== undefined
              ? { highlightLines: activeFile.highlightLines }
              : {})}
          />
        </div>
      </div>
    </div>
  );
}
