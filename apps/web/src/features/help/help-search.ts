import { KEYBOARD_SHORTCUTS, type ShortcutDefinition } from '../../app/registry/shortcuts';
import { getAllCaseStudies } from '../case-studies/case-studies-api';
import type { CaseStudyItem } from '../case-studies/types';
import { HELP_ARTICLES, HELP_ERROR_MAPPINGS, HELP_FAQS, HELP_GLOSSARY } from './help-registry';
import type { HelpArticle, HelpErrorMapping, HelpFaqItem, HelpGlossaryTerm } from './help-types';

export interface HelpSearchResults {
  readonly articles: readonly HelpArticle[];
  readonly shortcuts: readonly ShortcutDefinition[];
  readonly videos: readonly CaseStudyItem[];
  readonly glossary: readonly HelpGlossaryTerm[];
  readonly faqs: readonly HelpFaqItem[];
  readonly errors: readonly HelpErrorMapping[];
  readonly total: number;
}

export function searchHelp(rawQuery: string): HelpSearchResults {
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return {
      articles: [],
      shortcuts: [],
      videos: [],
      glossary: [],
      faqs: [],
      errors: [],
      total: 0,
    };
  }

  const articles = HELP_ARTICLES.filter((a) => {
    if (a.title.toLowerCase().includes(q)) return true;
    if (a.description.toLowerCase().includes(q)) return true;
    if (a.keywords.some((k) => k.toLowerCase().includes(q))) return true;
    if (a.errorCodes?.some((c) => c.toLowerCase().includes(q))) return true;
    return a.sections.some(
      (s) =>
        s.heading.toLowerCase().includes(q) ||
        s.shortcuts?.some(({ keys, action }) =>
          [keys.join('+'), keys.join(' '), action].some((value) => value.toLowerCase().includes(q)),
        ) ||
        [s.code?.content, s.code?.title, s.callout?.title, s.callout?.description].some((text) =>
          text?.toLowerCase().includes(q),
        ) ||
        s.paragraphs.some((p) => p.toLowerCase().includes(q)) ||
        s.terms?.some((term) =>
          [term.label, term.description].some((text) => text.toLowerCase().includes(q)),
        ) ||
        s.bullets?.some((b) => b.toLowerCase().includes(q)) ||
        s.steps?.some((st) => st.toLowerCase().includes(q)),
    );
  });

  const shortcuts = KEYBOARD_SHORTCUTS.filter(
    (s) =>
      s.label.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q) ||
      s.context.toLowerCase().includes(q) ||
      s.otherKeys.some((k) => k.toLowerCase().includes(q)) ||
      s.macKeys.some((k) => k.toLowerCase().includes(q)),
  );

  const videos = getAllCaseStudies().filter(
    (v) =>
      v.title.toLowerCase().includes(q) ||
      v.description.toLowerCase().includes(q) ||
      v.category.toLowerCase().includes(q) ||
      v.modules.some((m) => m.toLowerCase().includes(q)) ||
      v.algorithms.some((a) => a.toLowerCase().includes(q)),
  );

  const glossary = HELP_GLOSSARY.filter(
    (g) => g.term.toLowerCase().includes(q) || g.definition.toLowerCase().includes(q),
  );

  const faqs = HELP_FAQS.filter(
    (f) => f.question.toLowerCase().includes(q) || f.answer.toLowerCase().includes(q),
  );

  const errors = HELP_ERROR_MAPPINGS.filter(
    (e) => e.code.toLowerCase().includes(q) || e.label.toLowerCase().includes(q),
  );

  return {
    articles,
    shortcuts,
    videos,
    glossary,
    faqs,
    errors,
    total:
      articles.length +
      shortcuts.length +
      videos.length +
      glossary.length +
      faqs.length +
      errors.length,
  };
}
