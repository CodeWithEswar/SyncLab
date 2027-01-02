import type { ReactNode } from 'react';
import { cn } from '../../utils/cn.js';

export type InlineCodeKind =
  | 'default'
  | 'package'
  | 'external-package'
  | 'method'
  | 'type'
  | 'property'
  | 'constant'
  | 'error'
  | 'warning'
  | 'path'
  | 'env'
  | 'command';

const SYNCLAB_PKG_RE = /^@synclab\/[a-z0-9-]+(?:\/[a-z0-9._-]+)*(?:@[\w.-]+)?$/;
const ERROR_CODE_RE =
  /^[A-Z][A-Z0-9]*_(?:[A-Z0-9]+_)*(?:ERROR|FAILED|FAILURE|INVALID|CONFLICT|EXCEEDED|FORBIDDEN|MISSING|DENIED|REJECTED|TIMEOUT|EXPIRED|MISMATCH|REVOKED)$/;
const WARNING_CODE_RE = /^(?:OUTCOME_UNKNOWN|outcome_unknown)$/;
const ENV_VAR_RE = /^(?:SYNCLAB|VITE|SUPABASE)_[A-Z0-9_]+$|^(?:NODE_ENV|DATABASE_URL)$/;
const METHOD_CALL_RE = /^(?:[a-z][a-zA-Z0-9_]*\.)*[a-z][a-zA-Z0-9_]*\(.*\)$/;
const FILE_PATH_RE =
  /^(?:\.\.?\/)?(?:[a-zA-Z0-9_.-]+\/)+[a-zA-Z0-9_.-]*(?:\.[a-z0-9]+)?$|^[a-zA-Z0-9_.-]+\.(?:ts|tsx|js|jsx|mjs|cjs|json|jsonc|sql|css|mdx|md|yaml|yml|toml|sh|wasm|tgz)$/;
const PASCAL_TYPE_RE = /^[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)+$/;
const CLI_CMD_RE = /^(?:pnpm|npm|yarn|bun|node|git|synclab)\s+\S+/;

/**
 * Conservative semantic classifier for inline technical tokens.
 * Returns `'default'` whenever the category cannot be inferred reliably.
 */
export function classifyInlineCode(raw: string): InlineCodeKind {
  const value = raw.trim();
  if (!value || value.length > 120) return 'default';

  if (SYNCLAB_PKG_RE.test(value)) return 'package';
  if (WARNING_CODE_RE.test(value)) return 'warning';
  if (ERROR_CODE_RE.test(value)) return 'error';
  if (ENV_VAR_RE.test(value)) return 'env';
  if (METHOD_CALL_RE.test(value)) return 'method';
  if (CLI_CMD_RE.test(value)) return 'command';
  if (FILE_PATH_RE.test(value) && !value.startsWith('@')) return 'path';
  if (PASCAL_TYPE_RE.test(value)) return 'type';

  return 'default';
}

const KIND_CLASSES: Readonly<Record<InlineCodeKind, string>> = {
  default: 'bg-[var(--inline-code-bg)] text-[var(--inline-code-fg)]',
  package:
    'bg-[var(--inline-code-pkg-bg)] font-semibold text-[var(--inline-code-pkg-fg)]',
  'external-package': 'bg-[var(--inline-code-bg)] font-medium text-[var(--inline-code-pkg-fg)]',
  method: 'bg-[var(--inline-code-bg)] font-medium text-[var(--inline-code-fn-fg)]',
  type: 'bg-[var(--inline-code-bg)] font-medium text-[var(--inline-code-type-fg)]',
  property: 'bg-[var(--inline-code-bg)] text-[var(--inline-code-fg)]',
  constant: 'bg-[var(--inline-code-bg)] font-medium text-[var(--inline-code-const-fg)]',
  error: 'bg-[var(--inline-code-err-bg)] font-medium text-[var(--inline-code-err-fg)]',
  warning: 'bg-[var(--inline-code-warn-bg)] font-medium text-[var(--inline-code-warn-fg)]',
  path: 'bg-[var(--inline-code-bg)] text-[var(--inline-code-path-fg)]',
  env: 'bg-[var(--inline-code-warn-bg)] font-medium text-[var(--inline-code-env-fg)]',
  command: 'bg-[var(--inline-code-bg)] text-[var(--inline-code-fg)]',
};

/**
 * Standardized semantic inline code element across documentation and application views (CODE-002, CODE-006).
 * Conservatively classifies single-string tokens while leaving unknown content neutral.
 */
export function InlineCode({
  children,
  kind,
  className,
}: {
  readonly children: ReactNode;
  readonly kind?: InlineCodeKind | undefined;
  readonly className?: string;
}) {
  const resolvedKind: InlineCodeKind =
    kind ?? (typeof children === 'string' ? classifyInlineCode(children) : 'default');

  return (
    <code
      data-inline-kind={resolvedKind}
      className={cn(
        'rounded-[0.3rem] border border-[var(--inline-code-border)] px-1.5 py-[0.0625rem] font-mono text-[0.875em] leading-[1.45] font-medium [overflow-wrap:anywhere] whitespace-normal',
        KIND_CLASSES[resolvedKind],
        className,
      )}
    >
      {children}
    </code>
  );
}
