import type { LanguageRegistration } from 'shiki/core';
import type { SyncLabIconName } from '../../icons/index.js';

export type CanonicalLanguage =
  | 'typescript'
  | 'javascript'
  | 'tsx'
  | 'jsx'
  | 'python'
  | 'sql'
  | 'postgresql'
  | 'json'
  | 'jsonc'
  | 'bash'
  | 'shell'
  | 'powershell'
  | 'yaml'
  | 'toml'
  | 'markdown'
  | 'html'
  | 'css'
  | 'dockerfile'
  | 'diff'
  | 'plaintext';

export interface LanguageMeta {
  readonly id: CanonicalLanguage;
  readonly label: string;
  readonly shortLabel: string;
  readonly mimeType: string;
  readonly icon: SyncLabIconName;
  readonly extension: string;
  readonly shikiLang: string | null;
}

export const LANGUAGE_REGISTRY: Readonly<Record<CanonicalLanguage, LanguageMeta>> = {
  typescript: {
    id: 'typescript',
    label: 'TypeScript',
    shortLabel: 'TS',
    mimeType: 'text/typescript',
    icon: 'code',
    extension: 'ts',
    shikiLang: 'typescript',
  },
  javascript: {
    id: 'javascript',
    label: 'JavaScript',
    shortLabel: 'JS',
    mimeType: 'text/javascript',
    icon: 'code',
    extension: 'js',
    shikiLang: 'javascript',
  },
  tsx: {
    id: 'tsx',
    label: 'TSX',
    shortLabel: 'TSX',
    mimeType: 'text/typescript',
    icon: 'code',
    extension: 'tsx',
    shikiLang: 'tsx',
  },
  jsx: {
    id: 'jsx',
    label: 'JSX',
    shortLabel: 'JSX',
    mimeType: 'text/javascript',
    icon: 'code',
    extension: 'jsx',
    shikiLang: 'jsx',
  },
  python: {
    id: 'python',
    label: 'Python',
    shortLabel: 'PY',
    mimeType: 'text/x-python',
    icon: 'code',
    extension: 'py',
    shikiLang: 'python',
  },
  sql: {
    id: 'sql',
    label: 'SQL',
    shortLabel: 'SQL',
    mimeType: 'application/sql',
    icon: 'database',
    extension: 'sql',
    shikiLang: 'sql',
  },
  postgresql: {
    id: 'postgresql',
    label: 'PostgreSQL',
    shortLabel: 'PGSQL',
    mimeType: 'application/sql',
    icon: 'database',
    extension: 'sql',
    shikiLang: 'sql',
  },
  json: {
    id: 'json',
    label: 'JSON',
    shortLabel: 'JSON',
    mimeType: 'application/json',
    icon: 'workflow',
    extension: 'json',
    shikiLang: 'json',
  },
  jsonc: {
    id: 'jsonc',
    label: 'JSONC',
    shortLabel: 'JSONC',
    mimeType: 'application/json',
    icon: 'workflow',
    extension: 'jsonc',
    shikiLang: 'jsonc',
  },
  bash: {
    id: 'bash',
    label: 'Bash',
    shortLabel: 'SH',
    mimeType: 'text/x-shellscript',
    icon: 'terminal',
    extension: 'sh',
    shikiLang: 'bash',
  },
  shell: {
    id: 'shell',
    label: 'Shell',
    shortLabel: 'SH',
    mimeType: 'text/x-shellscript',
    icon: 'terminal',
    extension: 'sh',
    shikiLang: 'bash',
  },
  powershell: {
    id: 'powershell',
    label: 'PowerShell',
    shortLabel: 'PS1',
    mimeType: 'text/plain',
    icon: 'terminal',
    extension: 'ps1',
    shikiLang: 'powershell',
  },
  yaml: {
    id: 'yaml',
    label: 'YAML',
    shortLabel: 'YAML',
    mimeType: 'text/yaml',
    icon: 'layers',
    extension: 'yml',
    shikiLang: 'yaml',
  },
  toml: {
    id: 'toml',
    label: 'TOML',
    shortLabel: 'TOML',
    mimeType: 'text/plain',
    icon: 'layers',
    extension: 'toml',
    shikiLang: 'toml',
  },
  markdown: {
    id: 'markdown',
    label: 'Markdown',
    shortLabel: 'MD',
    mimeType: 'text/markdown',
    icon: 'book',
    extension: 'md',
    shikiLang: 'markdown',
  },
  html: {
    id: 'html',
    label: 'HTML',
    shortLabel: 'HTML',
    mimeType: 'text/html',
    icon: 'code',
    extension: 'html',
    shikiLang: 'html',
  },
  css: {
    id: 'css',
    label: 'CSS',
    shortLabel: 'CSS',
    mimeType: 'text/css',
    icon: 'code',
    extension: 'css',
    shikiLang: 'css',
  },
  dockerfile: {
    id: 'dockerfile',
    label: 'Dockerfile',
    shortLabel: 'DOCKER',
    mimeType: 'text/plain',
    icon: 'cube',
    extension: 'Dockerfile',
    shikiLang: 'dockerfile',
  },
  diff: {
    id: 'diff',
    label: 'Diff',
    shortLabel: 'DIFF',
    mimeType: 'text/x-diff',
    icon: 'convergence',
    extension: 'diff',
    shikiLang: 'diff',
  },
  plaintext: {
    id: 'plaintext',
    label: 'Plain Text',
    shortLabel: 'TXT',
    mimeType: 'text/plain',
    icon: 'code',
    extension: 'txt',
    shikiLang: null,
  },
};

const ALIAS_MAP: Readonly<Record<string, CanonicalLanguage>> = {
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  typescript: 'typescript',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  javascript: 'javascript',
  tsx: 'tsx',
  jsx: 'jsx',
  py: 'python',
  python: 'python',
  sql: 'sql',
  pgsql: 'postgresql',
  postgres: 'postgresql',
  postgresql: 'postgresql',
  json: 'json',
  jsonc: 'jsonc',
  bash: 'bash',
  sh: 'shell',
  shell: 'shell',
  zsh: 'shell',
  curl: 'bash',
  ps1: 'powershell',
  pwsh: 'powershell',
  powershell: 'powershell',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'toml',
  md: 'markdown',
  markdown: 'markdown',
  html: 'html',
  css: 'css',
  docker: 'dockerfile',
  dockerfile: 'dockerfile',
  diff: 'diff',
  text: 'plaintext',
  txt: 'plaintext',
  plain: 'plaintext',
  plaintext: 'plaintext',
};

export function resolveLanguage(language?: string): LanguageMeta {
  if (!language) return LANGUAGE_REGISTRY.plaintext;
  const key = language.trim().toLowerCase();
  const canonical = ALIAS_MAP[key] ?? 'plaintext';
  return LANGUAGE_REGISTRY[canonical];
}

type LangLoader = () => Promise<{ default: LanguageRegistration[] }>;

/**
 * Lazy grammar loaders so Shiki never bundles every grammar into the entry chunk (CODE-009).
 */
export const SHIKI_LANG_LOADERS: Readonly<Record<string, LangLoader>> = {
  typescript: () => import('shiki/langs/typescript.mjs'),
  javascript: () => import('shiki/langs/javascript.mjs'),
  tsx: () => import('shiki/langs/tsx.mjs'),
  jsx: () => import('shiki/langs/jsx.mjs'),
  python: () => import('shiki/langs/python.mjs'),
  sql: () => import('shiki/langs/sql.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  jsonc: () => import('shiki/langs/jsonc.mjs'),
  bash: () => import('shiki/langs/bash.mjs'),
  powershell: () => import('shiki/langs/powershell.mjs'),
  yaml: () => import('shiki/langs/yaml.mjs'),
  toml: () => import('shiki/langs/toml.mjs'),
  markdown: () => import('shiki/langs/markdown.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  dockerfile: () => import('shiki/langs/dockerfile.mjs'),
  diff: () => import('shiki/langs/diff.mjs'),
};
