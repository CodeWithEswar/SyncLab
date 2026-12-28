import { useEffect, useState } from 'react';
import { cn } from '../../utils/cn.js';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../navigation/index.js';
import { CodeBlock, type CodeBlockProps } from './CodeBlock.js';
import { TerminalBlock } from './TerminalBlock.js';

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

export interface PackageManagerTabsProps {
  readonly commands: Partial<Record<PackageManagerId, string>>;
  readonly title?: string;
  readonly illustrative?: boolean;
  readonly className?: string;
}

const PM_ORDER: readonly PackageManagerId[] = ['pnpm', 'npm', 'yarn', 'bun'];

/**
 * Package-manager command tabs persisting user preference across docs & showcases.
 */
export function PackageManagerTabs({
  commands,
  title = 'Install',
  illustrative = false,
  className,
}: PackageManagerTabsProps) {
  const available = PM_ORDER.filter((id) => Boolean(commands[id]));
  const [selected, setSelected] = useState<PackageManagerId>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = window.localStorage.getItem(PKG_STORAGE_KEY) as PackageManagerId | null;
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
        window.localStorage.setItem(PKG_STORAGE_KEY, id);
      } catch {
        // Ignore storage errors.
      }
    }
  };

  if (available.length === 0) return null;

  return (
    <Tabs
      value={selected}
      onValueChange={handleChange}
      className={cn('min-w-0 space-y-2', className)}
    >
      <TabsList aria-label="Package manager">
        {available.map((id) => (
          <TabsTrigger key={id} value={id}>
            {id}
          </TabsTrigger>
        ))}
      </TabsList>
      {available.map((id) => (
        <TabsContent key={id} value={id}>
          <TerminalBlock
            title={`${title} · ${id}`}
            command={commands[id] ?? ''}
            illustrative={illustrative}
          />
        </TabsContent>
      ))}
    </Tabs>
  );
}
