import {
  isValidElement,
  type AnchorHTMLAttributes,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import {
  Accordion,
  Badge,
  CodeBlock,
  CodeWorkspace,
  Icon,
  InlineCode,
  Kbd,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TerminalBlock,
  cn,
} from '@synclab/ui';
import { DocsCallout } from './DocsCallout';
import { DocsFile, DocsFileTree, DocsFolder } from './DocsFileTree';
import { DocsImage } from './DocsImage';
import { DocsLinkCard } from './DocsLinkCard';
import { DocsStep, DocsSteps } from './DocsSteps';
import { DocsTable } from './DocsTable';
import { isExternalHref, isSafeHref, slugifyHeading } from './docs-utils';

export { DocsTable };

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function createHeading(tag: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6') {
  const Tag = tag;
  return function DocsHeading({
    id,
    children,
    className,
    ...props
  }: HTMLAttributes<HTMLHeadingElement>) {
    const resolvedId = id ?? (tag !== 'h1' ? slugifyHeading(extractText(children)) : undefined);

    return (
      <Tag id={resolvedId} className={cn('min-w-0', className)} {...props}>
        {children}
      </Tag>
    );
  };
}

export function DocsLink({
  href = '',
  children,
  className,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement>) {
  if (!isSafeHref(href)) {
    return <span className={cn('text-[var(--foreground-muted)]', className)}>{children}</span>;
  }

  const classes = cn(
    'font-medium text-[var(--foreground)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--interactive-foreground)] hover:decoration-[var(--interactive-outline)] focus-visible:rounded-[var(--radius-compact)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
    className,
  );

  if (isExternalHref(href)) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(classes, 'inline-flex items-baseline gap-1')}
        {...props}
      >
        <span>{children}</span>
        <Icon name="externalLink" size={12} className="self-center opacity-70" />
      </a>
    );
  }

  if (href.startsWith('#')) {
    return (
      <a href={href} className={classes} {...props}>
        {children}
      </a>
    );
  }

  return (
    <Link to={href} className={classes} {...props}>
      {children}
    </Link>
  );
}

/**
 * Reuses the existing @synclab/ui Shiki CodeBlock for fenced MDX code blocks.
 * Never wraps fenced code in InlineCode styling or duplicates <pre>/<code> tags.
 */
const SHELL_LANGUAGES = new Set(['bash', 'sh', 'shell', 'zsh', 'powershell', 'pwsh', 'console']);

function DocsPre({ children }: HTMLAttributes<HTMLPreElement>) {
  if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
    const rawClass = children.props.className ?? '';
    const langMatch = /language-([a-z0-9_-]+)/i.exec(rawClass);
    const language = langMatch?.[1] ?? 'plaintext';
    const rawCode = extractText(children.props.children).replace(/\n$/, '');
    const isTerminal = SHELL_LANGUAGES.has(language.toLowerCase());
    return (
      <CodeBlock
        code={rawCode}
        variant={isTerminal ? 'terminal' : 'snippet'}
        language={language}
        showLineNumbers={false}
      />
    );
  }
  return <CodeBlock code={extractText(children)} language="plaintext" showLineNumbers={false} />;
}

function DocsTableHead({ children, className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead
      className={cn('border-b border-[var(--border)] bg-[var(--sidebar)]', className)}
      {...props}
    >
      {children}
    </thead>
  );
}

function DocsTableBody({ children, className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody className={cn('divide-y divide-[var(--border)] bg-[var(--card)]', className)} {...props}>
      {children}
    </tbody>
  );
}

function DocsTableRow({ children, className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={cn('transition-colors hover:bg-[var(--surface-hover)]/50', className)}
      {...props}
    >
      {children}
    </tr>
  );
}

function DocsTableHeaderCell({
  children,
  className,
  ...props
}: HTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={cn(
        'px-3.5 py-2.5 text-xs font-semibold tracking-[0.02em] whitespace-nowrap text-[var(--foreground)]',
        className,
      )}
      {...props}
    >
      {children}
    </th>
  );
}

function DocsTableCell({ children, className, ...props }: HTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={cn(
        'px-3.5 py-2.5 align-top text-sm text-[var(--foreground-secondary)]',
        className,
      )}
      {...props}
    >
      {children}
    </td>
  );
}

/**
 * Centralized single source of truth for Markdown / MDX element mappings.
 * Preserves existing @synclab/ui primitives without introducing competing libraries.
 */
export const docsMdxComponents = {
  h1: createHeading('h1'),
  h2: createHeading('h2'),
  h3: createHeading('h3'),
  h4: createHeading('h4'),
  h5: createHeading('h5'),
  h6: createHeading('h6'),
  a: DocsLink,
  code: InlineCode,
  pre: DocsPre,
  img: DocsImage,
  table: DocsTable,
  thead: DocsTableHead,
  tbody: DocsTableBody,
  tr: DocsTableRow,
  th: DocsTableHeaderCell,
  td: DocsTableCell,
  // Custom MDX authoring components
  Callout: DocsCallout,
  DocsImage,
  Kbd,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  Accordion,
  Steps: DocsSteps,
  Step: DocsStep,
  FileTree: DocsFileTree,
  Folder: DocsFolder,
  File: DocsFile,
  LinkCard: DocsLinkCard,
  Badge,
  Terminal: TerminalBlock,
  FileView: CodeWorkspace,
} as const;

export type DocsMdxComponentMap = typeof docsMdxComponents;

/** Convenience helper typing MDX `<Content components={docsMdxComponents} />` safely. */
export function renderMdxPreForCode(code: string, language: string): ReactElement {
  return <CodeBlock code={code} language={language} showLineNumbers={false} />;
}
