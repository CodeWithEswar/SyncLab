import { lazy, type ComponentType } from 'react';
import { ICONS, type SyncLabIconName } from '@synclab/ui';
import catalog, { type Entry } from 'virtual:design-system';
import type {
  DocsGroup,
  DocsInternalNavItem,
  DocsSearchEntry,
} from '../../features/docs/docs-types';
import { slugifyHeading } from '../../features/docs/mdx/docs-utils';

export const base = '/dev/design-system';
export const url = (id: string) => (id === 'introduction' ? base : base + '/' + id);
const icons: Record<string, SyncLabIconName> = {
  colors: 'themeAuto',
  typography: 'edit',
  icons: 'apps',
  spacing: 'gripVertical',
  button: 'pointer',
  input: 'edit',
  dialog: 'layers',
  'data-table': 'list',
  installation: 'download',
  usage: 'code',
  exports: 'package',
  contributing: 'github',
  accessibility: 'user',
  motion: 'play',
  theming: 'moon',
  status: 'syncArrows',
  breakpoints: 'device',
  canvas: 'topology',
};
const sections: [string, string, SyncLabIconName, string?][] = [
  [
    'start',
    'Getting started',
    'book',
    'introduction installation usage exports principles contributing',
  ],
  [
    'foundations',
    'Foundations',
    'layers',
    'colors typography spacing radius borders shadows icons motion breakpoints accessibility theming status',
  ],
  ['components', 'Components', 'cube'],
  ['application', 'Application components', 'apps'],
  ['systems', 'Distributed systems', 'topology'],
  ['documentation', 'Documentation', 'book'],
  ['patterns', 'Patterns', 'workflow'],
  ['resources', 'Resources', 'package'],
];
type Content = ComponentType<{ components: Record<string, unknown> }>;
const modules = import.meta.glob<{ default: Content }>('./articles/*/*.mdx');
export interface Article extends DocsInternalNavItem {
  entry: Entry;
  Body: React.LazyExoticComponent<Content>;
}
export const groups = sections
  .map(([categoryId, category, icon, order]) => {
    const items: Article[] = catalog.entries
      .filter((e) => e.group === categoryId)
      .sort((a, b) =>
        order
          ? order.split(' ').indexOf(a.id) - order.split(' ').indexOf(b.id)
          : a.title.localeCompare(b.title),
      )
      .map((entry) => {
        const { id, title, sourceFile, description, keywords } = entry;
        const load = modules['./articles/' + categoryId + '/' + id + '.mdx'];
        if (!load) throw new Error('Missing article ' + id);
        return {
          kind: 'page',
          id,
          title: id === 'introduction' ? 'Introduction' : title,
          slug: id,
          path: url(id),
          sourceFile,
          description,
          categoryId,
          category,
          section: 'guides',
          icon: icons[id] ?? icon,
          status: 'published',
          featureStatus: 'implemented',
          phase: 'Development',
          badges: [],
          keywords: id === 'icons' ? [...keywords, ...Object.keys(ICONS)] : keywords,
          headings: entry.headings.map((h) => ({ ...h, id: slugifyHeading(h.text) })),
          content: [],
          entry,
          Body: lazy(load),
        };
      });
    return {
      id: categoryId,
      title: category,
      section: 'guides',
      phase: 'Development',
      items,
      defaultExpanded: ['start', 'foundations'].includes(categoryId),
    } satisfies DocsGroup;
  })
  .filter((group) => group.items.length);
export const articles = groups.flatMap((g) => g.items);
export const search: DocsSearchEntry[] = articles.map(
  ({ id, title, description, category, path, icon, status, keywords }) => ({
    id,
    title,
    description,
    category,
    to: path,
    icon,
    status,
    keywords,
  }),
);
export const byId = new Map(articles.map((page) => [page.id, page]));
