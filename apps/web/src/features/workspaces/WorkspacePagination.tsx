import { Button, Icon, Select, type SelectOption } from '@synclab/ui';

const DEFAULT_PAGE_SIZE_OPTIONS: readonly SelectOption[] = [
  { value: '10', label: '10 / page' },
  { value: '20', label: '20 / page' },
  { value: '50', label: '50 / page' },
];

/**
 * Compact shared pagination bar for workspace collections.
 * Renders real ranges and controls without fabricating server totals.
 */
export function WorkspacePagination({
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  showPageSize = true,
}: {
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly onPageChange: (nextPage: number) => void;
  readonly onPageSizeChange?: (nextSize: number) => void;
  readonly pageSizeOptions?: readonly SelectOption[];
  readonly showPageSize?: boolean;
}) {
  if (totalItems === 0) return null;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.max(1, Math.min(page, totalPages));
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  if (totalPages <= 1 && (!showPageSize || totalItems <= 10)) return null;

  return (
    <nav
      aria-label="Pagination"
      className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3"
    >
      <p className="text-xs text-[var(--foreground-muted)] tabular-nums">
        Showing <span className="font-medium text-[var(--foreground)]">{start}</span>–
        <span className="font-medium text-[var(--foreground)]">{end}</span> of{' '}
        <span className="font-medium text-[var(--foreground)]">{totalItems}</span>
      </p>

      <div className="flex items-center gap-2">
        {showPageSize && onPageSizeChange ? (
          <Select
            aria-label="Items per page"
            value={String(pageSize)}
            onValueChange={(v) => onPageSizeChange(Number(v))}
            options={pageSizeOptions}
            className="h-8 w-[6.75rem] px-3 text-xs"
          />
        ) : null}
        <span className="hidden font-mono text-xs text-[var(--foreground-subtle)] tabular-nums sm:inline">
          {safePage}/{totalPages}
        </span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="Previous page"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            className="size-8 min-h-0 p-0"
          >
            <Icon name="arrowLeft" size={14} />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="Next page"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            className="size-8 min-h-0 p-0"
          >
            <Icon name="arrowRight" size={14} />
          </Button>
        </div>
      </div>
    </nav>
  );
}
