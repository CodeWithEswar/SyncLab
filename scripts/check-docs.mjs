import fs from 'node:fs';
import path from 'node:path';

const REQUIRED_ROOT_FILES = [
  'README.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'CHANGELOG.md',
  'CODE_OF_CONDUCT.md',
  'AGENTS.md',
];

const SCAN_DIRS = [
  '.agents/skills/synclab-engineering',
  'docs/architecture',
  'docs/case-studies',
  'docs/integrations',
  'docs/security',
  'docs/adr',
];

const SECRET_PATTERNS = [
  /sb_secret_[A-Za-z0-9_-]{10,}/,
  /GOCSPX-[A-Za-z0-9_-]{10,}/,
  /ghp_[A-Za-z0-9]{20,}/,
  /sbp_[A-Za-z0-9]{20,}/,
  /sk_live_[A-Za-z0-9]{10,}/,
];

function walkMarkdown(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkMarkdown(full));
    else if (entry.isFile() && entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

const errors = [];
for (const f of REQUIRED_ROOT_FILES) {
  if (!fs.existsSync(f)) errors.push(`Missing required root documentation file: ${f}`);
}

const mdFiles = [
  ...REQUIRED_ROOT_FILES.filter((f) => fs.existsSync(f)),
  ...SCAN_DIRS.flatMap(walkMarkdown),
];

const linkRegex = /\]\(([^)#]+)(?:#[^)]*)?\)/g;
let totalLinks = 0;

for (const file of mdFiles) {
  const content = fs.readFileSync(file, 'utf8');
  for (const pattern of SECRET_PATTERNS) {
    if (pattern.test(content)) {
      errors.push(`Potential secret matched pattern ${pattern} in ${file}`);
    }
  }
  for (const match of content.matchAll(linkRegex)) {
    const target = match[1];
    if (/^(https?:|mailto:|file:)/.test(target)) continue;
    totalLinks += 1;
    const resolved = path.resolve(path.dirname(file), target);
    if (!fs.existsSync(resolved)) {
      errors.push(`Broken internal link in ${file} -> ${target}`);
    }
  }
}

if (errors.length > 0) {
  console.error(`Documentation check FAILED (${errors.length} error(s)):`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(
  `Documentation check PASSED (${mdFiles.length} markdown files, ${totalLinks} internal links, 0 errors).`,
);

const { catalog } = await import('./design-system.mjs');
catalog(true);
