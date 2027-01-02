import type { SyncLabIconName } from '@synclab/ui';

export type DocsPageStatus = 'planned' | 'draft' | 'published' | 'archived';

export type FeatureStatus =
  'implemented' | 'experimental' | 'educational' | 'planned' | 'unverified';

export type DocsSectionId = 'home' | 'guides' | 'sdk' | 'academy' | 'security' | 'resources';

export interface DocsHeading {
  readonly id: string;
  readonly text: string;
  readonly level: 2 | 3;
}

export interface DocsCodeSample {
  readonly filename: string;
  readonly language: string;
  readonly code: string;
}

export type DocsInteractiveKind = 'lamport' | 'vector-clock' | 'pn-counter';
export type DocsTableKind =
  'sdk-methods' | 'react-hooks' | 'cli-commands' | 'error-codes' | 'guarantees' | 'glossary';

export interface DocsArticleSection {
  readonly heading: string;
  readonly id: string;
  readonly level: 2 | 3;
  readonly body: readonly string[];
  readonly bullets?: readonly string[];
  readonly code?: DocsCodeSample;
  readonly interactive?: DocsInteractiveKind;
  readonly table?: DocsTableKind;
}

export interface DocsInternalNavItem {
  readonly kind: 'page';
  readonly id: string;
  readonly title: string;
  readonly path: string;
  readonly slug: string;
  readonly description: string;
  readonly categoryId: string;
  readonly category: string;
  readonly section: DocsSectionId;
  readonly icon: SyncLabIconName;
  readonly status: DocsPageStatus;
  readonly featureStatus: FeatureStatus;
  readonly phase: string;
  readonly badges: readonly string[];
  readonly keywords: readonly string[];
  readonly aliases?: readonly string[];
  readonly relatedIds?: readonly string[];
  readonly headings: readonly DocsHeading[];
  readonly content: readonly DocsArticleSection[];
  readonly sourceFile?: string;
}

export interface DocsExternalNavItem {
  readonly kind: 'external';
  readonly id: string;
  readonly title: string;
  readonly href: string;
  readonly description: string;
  readonly categoryId: string;
  readonly category: string;
  readonly icon: SyncLabIconName;
  readonly keywords?: readonly string[];
}

export type DocsNavItem = DocsInternalNavItem | DocsExternalNavItem;

export interface DocsGroup {
  readonly id: string;
  readonly title: string;
  readonly phase: string;
  readonly section: DocsSectionId;
  readonly defaultExpanded: boolean;
  readonly items: readonly DocsNavItem[];
}

export interface DocsRouteAlias {
  readonly from: string;
  readonly to: string;
}

export interface DocsSearchEntry {
  readonly keywords?: readonly string[];
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly to: string;
  readonly icon: SyncLabIconName;
  readonly status: DocsPageStatus;
}

export interface DocsCoverageSummary {
  readonly totalCategories: number;
  readonly totalDestinations: number;
  readonly internalPages: number;
  readonly externalLinks: number;
  readonly published: number;
  readonly draft: number;
  readonly planned: number;
  readonly archived: number;
}
