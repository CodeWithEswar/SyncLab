import { useState, type ReactNode } from 'react';
import { Icon } from '../../icons/index.js';
import { SearchInput } from '../forms/index.js';
import { Pagination } from '../navigation/index.js';
import { Skeleton } from '../primitives/Misc.js';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './index.js';

export interface DataColumn<Row> {
  readonly label: string;
  readonly value: (row: Row) => string | number;
  readonly render?: (row: Row) => ReactNode;
}

/** Small, local collections. Remote filtering and authorization remain with the caller. */
export function DataTable<Row>({
  rows,
  columns,
  caption,
  getKey,
  pageSize = 10,
  loading = false,
  searchable = true,
}: {
  readonly rows: readonly Row[];
  readonly columns: readonly DataColumn<Row>[];
  readonly caption: string;
  readonly getKey: (row: Row) => string;
  readonly pageSize?: number;
  readonly loading?: boolean;
  /** Set to false when the caller renders its own unified search bar. */
  readonly searchable?: boolean;
}) {
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ index: number; descending: boolean } | null>(null);
  const size = Number.isSafeInteger(pageSize) && pageSize > 0 ? pageSize : 10;
  const query = filter.trim().toLocaleLowerCase();
  const visible = rows.filter(
    (row) =>
      !query ||
      columns.some((column) => String(column.value(row)).toLocaleLowerCase().includes(query)),
  );
  const column = sort && columns[sort.index];
  if (sort && column) {
    const collator = new Intl.Collator(undefined, { numeric: true });
    visible.sort((a, b) => {
      const left = column.value(a),
        right = column.value(b);
      const cmp =
        typeof left === 'number' && typeof right === 'number'
          ? left - right
          : collator.compare(String(left), String(right));
      return sort.descending ? -cmp : cmp;
    });
  }
  const total = Math.max(1, Math.ceil(visible.length / size));
  const current = Math.min(page, total);
  return (
    <div className="grid min-w-0 gap-3" aria-busy={loading}>
      {searchable ? (
        <SearchInput
          aria-label={`Filter ${caption}`}
          placeholder="Filter rows"
          value={filter}
          onChange={(event) => {
            setPage(1);
            setFilter(event.target.value);
          }}
          onClear={() => {
            setPage(1);
            setFilter('');
          }}
        />
      ) : null}
      <Table stickyHeader>
        <TableCaption>{caption}</TableCaption>
        <TableHeader>
          <TableRow>
            {columns.map((item, index) => {
              const active = sort?.index === index;
              return (
                <TableHead
                  key={item.label}
                  aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : 'none'}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSort({ index, descending: active ? !sort.descending : false });
                      setPage(1);
                    }}
                    className="inline-flex min-h-8 items-center gap-2"
                  >
                    {item.label}
                    <Icon
                      name={active ? (sort.descending ? 'chevronDown' : 'chevronUp') : 'sort'}
                      size={14}
                    />
                  </button>
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading || !visible.length ? (
            <TableRow>
              <TableCell colSpan={columns.length}>
                {loading ? (
                  <div role="status">
                    <span className="sr-only">Loading rows</span>
                    <Skeleton className="h-5 w-2/3" />
                  </div>
                ) : (
                  <span role="status">{query ? 'No matches' : 'No rows'}</span>
                )}
              </TableCell>
            </TableRow>
          ) : (
            visible.slice((current - 1) * size, current * size).map((row) => (
              <TableRow key={getKey(row)}>
                {columns.map((item) => (
                  <TableCell key={item.label}>
                    {item.render ? item.render(row) : item.value(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
      {!loading && total > 1 && (
        <Pagination page={current} totalPages={total} onPageChange={setPage} />
      )}
    </div>
  );
}

export function BarChart({
  label,
  series,
  unit = '',
}: {
  readonly label: string;
  readonly series: readonly { readonly name: string; readonly value: number }[];
  readonly unit?: string;
}) {
  const valid = series.filter((item) => Number.isFinite(item.value) && item.value >= 0);
  const max = valid.reduce((largest, item) => Math.max(item.value, largest), 0);
  return (
    <figure className="min-w-0 space-y-3">
      <figcaption className="text-sm font-medium">{label}</figcaption>
      {!valid.length && <p className="text-sm text-[var(--foreground-muted)]">No measurements</p>}
      {valid.map(({ name, value }, i) => (
        <div key={name} className="space-y-1.5">
          <div className="flex flex-wrap justify-between gap-2 text-xs">
            {name}
            <span className="font-mono">
              {value}
              {unit}
            </span>
          </div>
          <div
            aria-hidden="true"
            className="h-2 overflow-hidden rounded-full bg-[var(--secondary)]"
          >
            <div
              className="h-full origin-left motion-safe:transition-transform"
              style={{
                transform: `scaleX(${max ? value / max : 0})`,
                background: `var(--chart-${1 + (i % 5)})`,
              }}
            />
          </div>
        </div>
      ))}
    </figure>
  );
}
