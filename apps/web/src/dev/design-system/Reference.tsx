import { useState } from 'react';
import { Link } from 'react-router';
import {
  Accordion,
  Badge,
  Card,
  CodeBlock,
  CopyableValue,
  EmptyState,
  Icon,
  SearchInput,
} from '@synclab/ui';
import catalog, { type Entry, type Part, type Property } from 'virtual:design-system';
import { docsMdxComponents as M } from '../../features/docs/mdx/mdx-components';
import { articles, byId, url } from './registry';

const hints: Record<string, string> = {
  children: 'Content rendered inside the component.',
  className: 'Additional classes on the root element.',
  id: 'Unique DOM identifier.',
  variant: 'Selects the visual treatment.',
  tone: 'Sets the semantic color treatment.',
  size: 'Controls the rendered dimensions.',
  disabled: 'Prevents interaction.',
  loading: 'Signals pending work.',
  loadingText: 'Action label displayed during pending work.',
  asChild: 'Applies behavior to the supplied child.',
  leadingIcon: 'Glyph before the label.',
  trailingIcon: 'Glyph after the label.',
  value: 'Current controlled value.',
  defaultValue: 'Initial value for uncontrolled use.',
  checked: 'Current controlled selection.',
  defaultChecked: 'Initial uncontrolled selection.',
  open: 'Current controlled visibility.',
  defaultOpen: 'Initial uncontrolled visibility.',
  invalid: 'Marks an invalid entry.',
  readOnly: 'Allows reading without editing.',
  required: 'Requires a value for submission.',
  placeholder: 'Hint shown while empty.',
  type: 'Native control type.',
  name: 'Identifies this value.',
  title: 'Title or accessible heading.',
  label: 'Human-readable label.',
  icon: 'Glyph paired with the content.',
  dot: 'Shows a marker when no icon is supplied.',
  pill: 'Requests fully rounded corners.',
  options: 'Available choices in display order.',
  side: 'Preferred edge for placement.',
  align: 'Alignment relative to the trigger.',
  state: 'Current presentation state.',
  orientation: 'Axis of the layout.',
  description: 'Supporting explanation.',
  role: 'Semantic role for assistive technology.',
};
function describe(prop: Property) {
  if (prop.description) return prop.description;
  const name = prop.name;
  if (hints[name]) return hints[name];
  if (name.startsWith('aria-')) return 'Accessible ' + name.slice(5) + ' attribute.';
  if (/^on[A-Z]/.test(name))
    return (
      'Handles ' +
      name
        .slice(2)
        .replace(/[A-Z]/g, (c) => ' ' + c.toLowerCase())
        .trim() +
      '.'
    );
  return (
    name.replace(/[A-Z]/g, (c) => ' ' + c.toLowerCase()).replace(/^./, (c) => c.toUpperCase()) + '.'
  );
}
function PartTable({ part }: { part: Part }) {
  if (!part.props.length) return <p>No component-specific properties.</p>;
  return (
    <>
      <M.table aria-label={part.name + ' properties'}>
        <M.thead>
          <M.tr>
            {['Property', 'Type', 'Default', 'Required', 'Description'].map((h) => (
              <M.th key={h}>{h}</M.th>
            ))}
          </M.tr>
        </M.thead>
        <M.tbody>
          {part.props.map((prop) => (
            <M.tr key={prop.name}>
              <M.td>
                <code>{prop.name}</code>
                {prop.deprecated && ' (deprecated)'}
              </M.td>
              <M.td>
                <span className="block min-w-36 max-w-80 font-mono text-xs [overflow-wrap:anywhere]">
                  {prop.type}
                </span>
              </M.td>
              <M.td>{prop.initial ?? '—'}</M.td>
              <M.td>{prop.required ? 'Yes' : 'No'}</M.td>
              <M.td>
                <span className="block min-w-40">{describe(prop)}</span>
              </M.td>
            </M.tr>
          ))}
        </M.tbody>
      </M.table>
      {part.native > 0 && (
        <p className="text-xs">
          Also inherits native React attributes. Common fields are listed above.
        </p>
      )}
    </>
  );
}
export function PropsTable({ entry }: { entry: Entry }) {
  return (
    <div className="min-w-0 space-y-4">
      <p className="text-sm text-[var(--foreground-muted)]">
        Defaults show literal values declared in the implementation. A dash means no literal default
        was extracted.
      </p>
      {entry.parts.map((p, i) =>
        i === 0 ? (
          <PartTable key={p.name} part={p} />
        ) : (
          <Card
            key={p.name}
            className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 sm:px-5 [&>*]:border-b-0"
          >
            <Accordion title={p.name} variant="settings">
              <div className="min-w-0 pt-1">
                <PartTable part={p} />
              </div>
            </Accordion>
          </Card>
        ),
      )}
    </div>
  );
}
export function Variants({ entry }: { entry: Entry }) {
  const rows = entry.parts.flatMap((part) =>
    part.props
      .filter(
        (p) =>
          p.choices.length > 1 &&
          p.choices.length <= 20 &&
          [
            'variant',
            'tone',
            'size',
            'level',
            'side',
            'orientation',
            'state',
            'direction',
          ].includes(p.name),
      )
      .map((p) => ({ partName: part.name, prop: p })),
  );
  if (rows.length === 0) return null;
  return (
    <Card className="divide-y divide-[var(--border)] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-1 sm:px-5">
      {rows.map(({ partName, prop }) => (
        <div
          key={partName + prop.name}
          className="flex min-w-0 flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
        >
          <div className="flex min-w-0 items-center justify-between gap-2 text-sm sm:justify-start">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate font-semibold text-[var(--foreground)]">{partName}</span>
              <span className="text-[var(--foreground-subtle)]">·</span>
              <code className="font-mono text-xs text-[var(--foreground-muted)]">{prop.name}</code>
            </div>
            <span className="shrink-0 font-mono text-[0.6875rem] text-[var(--foreground-subtle)] tabular-nums sm:hidden">
              {prop.choices.length}
            </span>
          </div>
          <div className="flex min-w-0 flex-nowrap gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:justify-end sm:overflow-visible sm:pb-0">
            {prop.choices.map((c) => (
              <Badge key={c} tone="neutral" size="compact" className="shrink-0 font-mono whitespace-nowrap">
                {c}
              </Badge>
            ))}
          </div>
        </div>
      ))}
    </Card>
  );
}
export function Imports({ entry }: { entry: Entry }) {
  if (entry.group !== 'components')
    return (
      <p>
        This component belongs to the web application. See the source locations below for its module
        and callers.
      </p>
    );
  return (
    <CodeBlock
      language="tsx"
      showLineNumbers={false}
      defaultWrap
      allowCopy
      allowWrapToggle
      code={'import { ' + entry.parts.map((p) => p.name).join(', ') + " } from '@synclab/ui'"}
    />
  );
}
export function Usage({ entry }: { entry: Entry }) {
  return (
    <div className="min-w-0 space-y-3">
      {entry.parts.map((part) => {
        const count = part.usage.length;
        const usageTitle = `Used in ${count} web ${count === 1 ? 'file' : 'files'}`;
        return (
          <Card
            key={part.name}
            className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
          >
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-[var(--foreground)]">{part.name}</span>
                <Badge tone="neutral" size="compact" className="tabular-nums">
                  {count} {count === 1 ? 'caller' : 'callers'}
                </Badge>
              </div>
              <CopyableValue
                value={part.source}
                displayValue={part.source}
                label={`Copy ${part.source}`}
                className="max-w-full"
              />
            </div>

            {count > 0 ? (
              <div className="mt-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/40 px-3.5 [&>*]:border-b-0">
                <Accordion title={usageTitle} variant="settings">
                  <ul className="scrollbar-premium max-h-64 space-y-1.5 overflow-y-auto pr-1">
                    {part.usage.map((f) => (
                      <li key={f} className="min-w-0">
                        <code
                          title={f}
                          className="block truncate rounded-[var(--radius-inline-code)] border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 font-mono text-xs text-[var(--foreground-secondary)]"
                        >
                          {f}
                        </code>
                      </li>
                    ))}
                  </ul>
                </Accordion>
              </div>
            ) : (
              <p className="mt-2.5 text-xs text-[var(--foreground-muted)]">
                No direct JSX usage found outside the portal.
              </p>
            )}
          </Card>
        );
      })}
    </div>
  );
}
export function Links({ ids }: { ids: string }) {
  return (
    <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-3">
      {ids.split(' ').map((id) => {
        const a = byId.get(id);
        return a ? (
          <M.LinkCard
            key={id}
            title={a.title}
            description={a.description}
            href={a.path}
            icon={a.icon}
          />
        ) : null;
      })}
    </div>
  );
}
export function Related({ entry }: { entry: Entry }) {
  const files = new Set(entry.parts.flatMap((p) => p.usage));
  const candidates = articles
    .filter((a) => a.id !== entry.id && a.entry.parts.length)
    .map((a) => ({
      a,
      score: a.entry.parts.reduce((n, p) => n + p.usage.filter((f) => files.has(f)).length, 0),
    }))
    .sort((a, b) => b.score - a.score);
  const related = candidates.slice(0, 3);
  if (related.length === 0) return null;
  return (
    <div className="min-w-0 space-y-2.5 pt-2">
      <p className="text-xs font-semibold text-[var(--foreground-subtle)]">Related components</p>
      <div className="flex min-w-0 flex-nowrap gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-visible">
        {related.map(({ a }) => (
          <Link
            key={a.id}
            to={a.path}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium whitespace-nowrap no-underline text-[var(--foreground-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            <Icon name={a.icon} size={13} className="shrink-0 text-[var(--foreground-muted)]" />
            <span>{a.title}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
export function Inventory() {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const items = articles.flatMap((a) => a.entry.parts.map((p) => ({ ...p, page: a })));
  const shared = items.filter((p) => p.page.categoryId === 'components');
  const features = catalog.inventory.map((p) => ({
    ...p,
    page: items.find((i) => i.source === p.source && i.name === p.name)?.page,
  }));

  const groups = [
    { id: 'shared', title: 'Public UI components', items: shared },
    { id: 'features', title: 'Application exports', items: features },
  ].map((group) => ({
    ...group,
    filtered: q
      ? group.items.filter((p) => (p.name + ' ' + p.source).toLowerCase().includes(q))
      : group.items,
  }));
  const totalMatches = groups.reduce((sum, g) => sum + g.filtered.length, 0);

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 sm:max-w-sm">
          <SearchInput
            aria-label="Filter component inventory"
            placeholder="Filter by name or module…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onClear={() => setQuery('')}
          />
        </div>
        <Badge tone="neutral" size="compact" className="w-fit tabular-nums">
          {totalMatches} {totalMatches === 1 ? 'component' : 'components'}
        </Badge>
      </div>

      {totalMatches === 0 ? (
        <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6">
          <EmptyState
            icon="search"
            title="No matching components"
            description="Try searching by component name or feature module path."
          />
        </Card>
      ) : (
        groups.map((group) => {
          if (q && group.filtered.length === 0) return null;
          return (
            <Card
              key={group.id}
              className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)]/40 px-4 py-3 sm:px-5">
                <span className="text-sm font-semibold text-[var(--foreground)]">
                  {group.title}
                </span>
                <Badge tone="neutral" size="compact" className="tabular-nums">
                  {group.filtered.length}
                </Badge>
              </div>
              <div className="scrollbar-premium max-h-96 divide-y divide-[var(--border)] overflow-y-auto">
                {group.filtered.map((item) => (
                  <div
                    key={item.source + item.name}
                    className="flex min-w-0 flex-col gap-1 px-4 py-2.5 text-sm transition-colors hover:bg-[var(--surface-hover)]/45 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5"
                  >
                    <div className="min-w-0 font-medium text-[var(--foreground)]">
                      {item.page ? (
                        <Link
                          className="inline-flex items-center gap-1.5 no-underline transition-colors hover:underline"
                          to={url(item.page.id)}
                        >
                          <span>{item.name}</span>
                          <Icon name="arrowRight" size={12} className="text-[var(--foreground-subtle)]" />
                        </Link>
                      ) : (
                        item.name
                      )}
                    </div>
                    <code
                      title={item.source}
                      className="min-w-0 truncate font-mono text-xs text-[var(--foreground-muted)] sm:max-w-[55%] sm:text-right"
                    >
                      {item.source}
                    </code>
                  </div>
                ))}
              </div>
            </Card>
          );
        })
      )}
    </div>
  );
}
export function Exports() {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const sections = [
    {
      id: 'paths',
      title: 'Public import paths',
      description: 'Supported package entry points and stylesheet exports.',
      items: catalog.paths.map((p) => (p === '.' ? '@synclab/ui' : '@synclab/ui' + p.slice(1))),
      copyable: true,
    },
    {
      id: 'utilities',
      title: 'Values, utilities and hooks',
      description: 'Runtime constants, theme helpers, formatters, and React hooks.',
      items: catalog.utilities,
      copyable: false,
    },
    {
      id: 'types',
      title: 'Types',
      description: 'Exported TypeScript interfaces, unions, and prop contracts.',
      items: catalog.types,
      copyable: false,
    },
  ].map((section) => ({
    ...section,
    filtered: q ? section.items.filter((item) => item.toLowerCase().includes(q)) : section.items,
  }));

  const totalMatches = sections.reduce((sum, s) => sum + s.filtered.length, 0);

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 sm:max-w-sm">
          <SearchInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onClear={() => setQuery('')}
            placeholder="Filter import paths, utilities, or types…"
            aria-label="Filter package exports"
          />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge tone="neutral" size="compact" className="tabular-nums">
            {totalMatches} export{totalMatches === 1 ? '' : 's'}
          </Badge>
        </div>
      </div>

      {totalMatches === 0 ? (
        <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6">
          <EmptyState
            icon="search"
            title="No matching exports"
            description="Try searching for token, theme, icon, button, badge, or format."
          />
        </Card>
      ) : (
        <div className="min-w-0 space-y-3">
          {sections.map((section, idx) => {
            if (q && section.filtered.length === 0) return null;
            return (
              <Card
                key={section.id}
                className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 sm:px-5 [&>*]:border-b-0"
              >
                <Accordion
                  key={`${section.id}-${q ? 'search' : 'idle'}`}
                  title={`${section.title} (${section.filtered.length})`}
                  variant="settings"
                  defaultOpen={idx === 0 || q.length > 0}
                >
                  <div className="min-w-0 space-y-3">
                    <p className="text-xs text-[var(--foreground-muted)]">{section.description}</p>
                    {section.copyable ? (
                      <div className="flex min-w-0 flex-wrap gap-2">
                        {section.filtered.map((item) => (
                          <CopyableValue
                            key={item}
                            value={item}
                            label={`Copy ${item}`}
                            className="max-w-full"
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="scrollbar-premium max-h-80 overflow-y-auto pr-1">
                        <div className="grid min-w-0 grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                          {section.filtered.map((item) => (
                            <code
                              key={item}
                              title={item}
                              className="min-w-0 truncate rounded-[var(--radius-inline-code)] border border-[var(--border)] bg-[var(--surface-elevated)]/55 px-2.5 py-1.5 font-mono text-xs text-[var(--foreground-secondary)]"
                            >
                              {item}
                            </code>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </Accordion>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
