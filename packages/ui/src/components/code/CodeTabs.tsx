import { useEffect, useState } from 'react';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { Select } from '../forms/index.js';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../navigation/index.js';
import { CodeBlock, type CodeBlockProps } from './CodeBlock.js';
import {
  CodeBrandIcon,
  CodeStatusPopover,
  MacWindowDots,
  ShellCommandTokens,
  type CodeStatusInfo,
} from './CodeWindowHeader.js';
import { CopyCodeButton } from './CopyCodeButton.js';
import { useCodeTheme } from './useCodeTheme.js';

export interface CodeTabItem {
  readonly id: string;
  readonly label: string;
  readonly code: string;
  readonly language?: string;
  readonly filename?: string;
  readonly showLineNumbers?: boolean;
  readonly highlightLines?: readonly number[];
}

export interface CodeTabsProps {
  readonly items: readonly CodeTabItem[];
  readonly defaultTabId?: string;
  readonly allowExpand?: boolean;
  readonly className?: string;
}

/**
 * Multi-language accessible code switcher built on @synclab/ui Tabs + Shiki CodeBlock.
 */
export function CodeTabs({ items, defaultTabId, allowExpand = false, className }: CodeTabsProps) {
  const initial = defaultTabId ?? items[0]?.id ?? '';
  if (items.length === 0) return null;

  return (
    <Tabs defaultValue={initial} className={cn('min-w-0 space-y-2.5', className)}>
      <TabsList aria-label="Code language tabs" className="scrollbar-horizontal max-w-full">
        {items.map((item) => (
          <TabsTrigger key={item.id} value={item.id}>
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {items.map((item) => {
        const blockProps: CodeBlockProps = {
          code: item.code,
          allowExpand,
          ...(item.language !== undefined ? { language: item.language } : {}),
          ...(item.filename !== undefined ? { filename: item.filename } : {}),
          ...(item.showLineNumbers !== undefined ? { showLineNumbers: item.showLineNumbers } : {}),
          ...(item.highlightLines !== undefined ? { highlightLines: item.highlightLines } : {}),
        };
        return (
          <TabsContent key={item.id} value={item.id}>
            <CodeBlock {...blockProps} />
          </TabsContent>
        );
      })}
    </Tabs>
  );
}

export type PackageManagerId = 'pnpm' | 'npm' | 'yarn' | 'bun';

const PKG_STORAGE_KEY = 'synclab:pkg-manager';

const PM_LABELS: Readonly<Record<PackageManagerId, string>> = {
  pnpm: 'pnpm',
  npm: 'npm',
  yarn: 'Yarn',
  bun: 'Bun',
};

export interface PackageManagerTabsProps {
  readonly commands: Partial<Record<PackageManagerId, string>>;
  readonly title?: string;
  readonly prompt?: string;
  readonly status?: CodeStatusInfo;
  readonly illustrative?: boolean;
  readonly storageKey?: string;
  readonly className?: string;
}

const PM_ORDER: readonly PackageManagerId[] = ['pnpm', 'npm', 'yarn', 'bun'];

/**
 * Shared macOS-style terminal package-manager command block with official colored brand icons,
 * underline tabs (Select on narrow mobile), optional status popover, and persisted local preference.
 */
export function PackageManagerTabs({
  commands,
  title = 'Terminal',
  prompt = '$',
  status,
  illustrative = false,
  storageKey = PKG_STORAGE_KEY,
  className,
}: PackageManagerTabsProps) {
  const theme = useCodeTheme();
  const available = PM_ORDER.filter((id) => Boolean(commands[id]));
  const [selected, setSelected] = useState<PackageManagerId>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = window.localStorage.getItem(storageKey) as PackageManagerId | null;
        if (stored && available.includes(stored)) return stored;
      } catch {
        // Ignore storage errors.
      }
    }
    return available[0] ?? 'pnpm';
  });

  useEffect(() => {
    if (!available.includes(selected) && available[0]) {
      setSelected(available[0]);
    }
  }, [available, selected]);

  const handleChange = (next: string) => {
    const id = next as PackageManagerId;
    setSelected(id);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(storageKey, id);
      } catch {
        // Ignore storage errors.
      }
    }
  };

  if (available.length === 0) return null;

  const activeCommand = commands[selected] ?? '';
  const resolvedStatus: CodeStatusInfo | undefined =
    status ??
    (illustrative
      ? {
          title: 'Illustrative command',
          description: 'Shown as a reference example. Verify against workspace scripts before running.',
          tone: 'info',
        }
      : undefined);

  return (
    <div
      data-ui-code={theme}
      data-code-theme={theme}
      data-code-variant="terminal"
      className={cn(
        'min-w-0 max-w-full overflow-hidden rounded-[var(--radius-code-block)] border border-[var(--code-border)] bg-[var(--code-background)]',
        className,
      )}
    >
      <Tabs value={selected} onValueChange={handleChange}>
        <div className="grid h-10 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-[var(--code-border)] bg-[var(--code-header)] px-3.5">
          <MacWindowDots />

          <div className="flex min-w-0 items-center justify-start gap-1.5">
            <Icon name="terminal" size={13} className="shrink-0 text-[var(--foreground-muted)]" />
            <span className="truncate font-mono text-xs font-medium text-[var(--foreground)]">
              {title}
            </span>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-0.5">
            {resolvedStatus ? <CodeStatusPopover status={resolvedStatus} /> : null}
            <CopyCodeButton
              value={activeCommand}
              ariaLabel={`Copy ${selected} command`}
              iconOnly
            />
          </div>
        </div>

        <div className="flex h-9 min-w-0 items-center border-b border-[var(--code-border)]/70 bg-[var(--code-header)]/60 px-3">
          <TabsList
            variant="underline"
            aria-label="Package manager"
            className="scrollbar-none hidden w-auto gap-0.5 border-b-0 sm:flex sm:gap-1"
          >
            {available.map((id) => (
              <TabsTrigger key={id} value={id} className="h-9 gap-1.5 px-2.5 text-xs">
                <CodeBrandIcon name={id} size={13} />
                {PM_LABELS[id]}
              </TabsTrigger>
            ))}
          </TabsList>

          <div className="min-w-0 sm:hidden">
            <Select
              value={selected}
              onValueChange={handleChange}
              aria-label="Package manager"
              className="h-7 min-h-7 w-auto min-w-[6.5rem] border-[var(--code-border)] bg-transparent px-2.5 text-xs"
              options={available.map((id) => ({ value: id, label: PM_LABELS[id] }))}
            />
          </div>
        </div>

        <div className="scrollbar-premium overflow-x-auto px-3.5 py-3">
          {available.map((id) => (
            <TabsContent
              key={id}
              value={id}
              className="m-0 font-mono text-[0.8125rem] leading-[1.65] text-[var(--code-foreground)]"
            >
              <pre className="m-0 flex items-start gap-2 whitespace-pre">
                <span aria-hidden="true" className="shrink-0 select-none text-[var(--code-line-number)]">
                  {prompt}
                </span>
                <code>
                  <ShellCommandTokens command={commands[id] ?? ''} />
                </code>
              </pre>
            </TabsContent>
          ))}
        </div>
      </Tabs>
    </div>
  );
}
