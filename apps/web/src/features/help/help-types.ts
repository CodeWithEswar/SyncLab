import type { SyncLabIconName } from '@synclab/ui';

export type HelpCategoryId =
  | 'getting-started'
  | 'studios'
  | 'workflows'
  | 'troubleshooting'
  | 'architecture'
  | 'algorithms'
  | 'security'
  | 'persistence';

export type HelpSectionId =
  'overview' | HelpCategoryId | 'shortcuts' | 'videos' | 'glossary' | 'faqs' | 'release-notes';

export interface HelpCategoryMeta {
  readonly id: HelpCategoryId;
  readonly title: string;
  readonly description: string;
  readonly icon: SyncLabIconName;
}

export interface HelpArticleSection {
  readonly id: string;
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly terms?: readonly {
    readonly label: string;
    readonly description: string;
    readonly icon?: SyncLabIconName;
  }[];
  readonly shortcuts?: readonly { readonly keys: readonly string[]; readonly action: string }[];
  readonly steps?: readonly string[];
  readonly bullets?: readonly string[];
  readonly code?: {
    readonly title: string;
    readonly language: string;
    readonly content: string;
  };
  readonly callout?: {
    readonly tone: 'info' | 'warning';
    readonly title: string;
    readonly description: string;
  };
}

export interface HelpArticle {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly category: HelpCategoryId;
  readonly keywords: readonly string[];
  readonly availability: 'Available' | 'Project + Sandbox' | 'Sandbox' | 'Reference';
  readonly popular?: boolean;
  readonly errorCodes?: readonly string[];
  readonly relatedRoutes?: readonly {
    readonly label: string;
    readonly path: string;
  }[];
  readonly docsPath?: string;
  readonly relatedArticles?: readonly string[];
  readonly sections: readonly HelpArticleSection[];
}

export interface HelpGlossaryTerm {
  readonly id: string;
  readonly term: string;
  readonly definition: string;
  readonly relatedArticleId?: string;
  readonly studioPath?: string;
}

export interface HelpFaqItem {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
  readonly relatedArticleId?: string;
}

export interface HelpErrorMapping {
  readonly code: string;
  readonly label: string;
  readonly articleId: string;
  readonly studioPath: string;
}
