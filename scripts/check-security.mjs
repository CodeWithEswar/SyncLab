import fs from 'node:fs';
import path from 'node:path';

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.turbo', 'coverage', '.git'].includes(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(full));
    else if (e.isFile()) out.push(full);
  }
  return out;
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const errors = [];

// 1. Dangerous sink scan across production source (comments stripped to prevent false positives).
const srcFiles = [...walk('apps'), ...walk('packages')].filter(
  (f) =>
    /\.(ts|tsx|js|mjs|cjs)$/.test(f) &&
    !f.includes('__tests__') &&
    !f.endsWith('.test.ts') &&
    !f.endsWith('.test.tsx'),
);

const sinkChecks = [
  ['dangerouslySetInnerHTML', /\bdangerouslySetInnerHTML\b/],
  ['eval()', /\beval\s*\(/],
  ['new Function()', /\bnew\s+Function\s*\(/],
  ['shell: true', /shell\s*:\s*true/],
];

for (const file of srcFiles) {
  const cleaned = stripComments(fs.readFileSync(file, 'utf8'));
  for (const [label, regex] of sinkChecks) {
    if (regex.test(cleaned)) {
      errors.push(`Forbidden sink (${label}) in ${file}`);
    }
  }
}

// 2. Supabase migration RLS & SECURITY DEFINER search_path checks.
const migrations = walk('supabase/migrations')
  .filter((f) => f.endsWith('.sql'))
  .sort();
const createdTables = [];
const rlsEnabled = new Set();

for (const m of migrations) {
  const sql = fs.readFileSync(m, 'utf8');
  for (const match of sql.matchAll(
    /create\s+table(?:\s+if\s+not\s+exists)?\s+(?:public\.)?([a-z0-9_]+)/gi,
  )) {
    const tbl = (match[1] ?? '').toLowerCase();
    if (tbl && !tbl.includes('.')) createdTables.push({ file: path.basename(m), table: tbl });
  }
  for (const match of sql.matchAll(
    /alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?([a-z0-9_]+)\s+enable\s+row\s+level\s+security/gi,
  )) {
    rlsEnabled.add((match[1] ?? '').toLowerCase());
  }
  for (const block of sql.split(/create\s+(?:or\s+replace\s+)?function\s+/i).slice(1)) {
    const head = block.slice(0, 1200);
    if (/security\s+definer/i.test(head) && !/search_path/i.test(head)) {
      errors.push(`SECURITY DEFINER function missing search_path in ${path.basename(m)}`);
    }
  }
}

for (const t of createdTables) {
  if (!rlsEnabled.has(t.table)) {
    errors.push(`Table public.${t.table} (${t.file}) missing ENABLE ROW LEVEL SECURITY`);
  }
}

// 3. Built client bundle secret scan.
const secretPatterns = [
  /sb_secret_[A-Za-z0-9_-]{10,}/,
  /GOCSPX-[A-Za-z0-9_-]{10,}/,
  /ghp_[A-Za-z0-9]{20,}/,
  /sbp_[A-Za-z0-9]{20,}/,
  /sk_live_[A-Za-z0-9]{10,}/,
];
let distScanned = 0;
if (fs.existsSync('apps/web/dist')) {
  for (const f of walk('apps/web/dist').filter((x) => /\.(js|css|html)$/.test(x))) {
    distScanned += 1;
    const text = fs.readFileSync(f, 'utf8');
    for (const p of secretPatterns) {
      if (p.test(text)) errors.push(`Potential secret matched ${p} in ${f}`);
    }
  }
}

if (errors.length > 0) {
  console.error(`Security check FAILED (${errors.length} error(s)):`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(
  `Security check PASSED (${srcFiles.length} src files, ${createdTables.length} SQL tables w/ RLS, ${migrations.length} migrations, ${distScanned} dist assets, 0 errors).`,
);
