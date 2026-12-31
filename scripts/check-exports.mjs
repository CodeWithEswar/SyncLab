import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'coverage') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const packagesDir = path.join(ROOT, 'packages');
const pkgDirs = fs
  .readdirSync(packagesDir)
  .filter((d) => fs.existsSync(path.join(packagesDir, d, 'package.json')));

const pkgMap = new Map();
for (const d of pkgDirs) {
  const pkgPath = path.join(packagesDir, d, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkgMap.set(pkg.name, { dir: path.join(packagesDir, d), pkg });
}

function collectRuntimeExports(jsPath, seen = new Set()) {
  if (seen.has(jsPath) || !fs.existsSync(jsPath)) return new Set();
  seen.add(jsPath);
  const src = fs.readFileSync(jsPath, 'utf8');
  const names = new Set();
  if (/export\s+default\b/.test(src)) names.add('default');

  for (const match of src.matchAll(
    /export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/g,
  )) {
    names.add(match[1]);
  }
  for (const match of src.matchAll(/export\s*\{([^}]+)\}(?:\s*from\s*['"]([^'"]+)['"])?/g)) {
    for (const part of match[1].split(',')) {
      const trimmed = part.trim();
      if (!trimmed || trimmed.startsWith('type ')) continue;
      const asMatch = /\bas\s+([A-Za-z0-9_$]+)$/.exec(trimmed);
      const exportedName = asMatch ? asMatch[1] : trimmed.split(/\s+/)[0];
      if (exportedName) names.add(exportedName);
    }
  }
  for (const match of src.matchAll(/export\s+\*\s+from\s+['"]([^'"]+)['"]/g)) {
    const target = path.resolve(path.dirname(jsPath), match[1]);
    for (const n of collectRuntimeExports(target, seen)) names.add(n);
  }
  return names;
}

const exportCache = new Map();
function resolveSubpathExports(pkgName, subpath) {
  const cacheKey = `${pkgName}::${subpath}`;
  if (exportCache.has(cacheKey)) return exportCache.get(cacheKey);
  const info = pkgMap.get(pkgName);
  if (!info) return null;

  const exportsField = info.pkg.exports;
  let entry =
    exportsField && typeof exportsField === 'object'
      ? (exportsField[subpath] ?? null)
      : subpath === '.'
        ? info.pkg.main
        : null;
  if (entry && typeof entry === 'object') entry = entry.import ?? entry.default;
  if (!entry) return { missingSubpath: true };
  if (typeof entry === 'string' && entry.endsWith('.css')) return { css: true };

  const target = path.resolve(info.dir, entry);
  if (!fs.existsSync(target)) {
    return { missingDist: path.relative(ROOT, target) };
  }
  const result = { names: collectRuntimeExports(target), target };
  exportCache.set(cacheKey, result);
  return result;
}

const sourceFiles = [...walk(path.join(ROOT, 'apps')), ...walk(packagesDir)].filter((file) =>
  file.includes(`${path.sep}src${path.sep}`),
);

const issues = [];
for (const file of sourceFiles) {
  const src = fs.readFileSync(file, 'utf8');
  if (!src.includes('@synclab/')) continue;
  const tree = ts.createSourceFile(file, src, ts.ScriptTarget.Latest);
  for (const node of tree.statements) {
    if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) continue;
    const spec = node.moduleSpecifier.text;
    if (!spec.startsWith('@synclab/') || node.importClause?.isTypeOnly) continue;
    const bindings = node.importClause?.namedBindings;
    const imported =
      bindings && ts.isNamedImports(bindings)
        ? bindings.elements.filter((e) => !e.isTypeOnly).map((e) => (e.propertyName ?? e.name).text)
        : [];
    if (node.importClause?.name) imported.push('default');
    const parts = spec.split('/');
    const pkgName = `${parts[0]}/${parts[1]}`;
    const subpath = parts.length > 2 ? `./${parts.slice(2).join('/')}` : '.';
    const info = resolveSubpathExports(pkgName, subpath);
    if (!info || info.css) continue;
    if (info.missingSubpath) {
      issues.push(`${path.relative(ROOT, file)}: missing package.json export subpath "${spec}"`);
      continue;
    }
    if (info.missingDist) {
      issues.push(`${path.relative(ROOT, file)}: missing built entry "${info.missingDist}"`);
      continue;
    }
    for (const original of imported) {
      if (original && !info.names.has(original)) {
        issues.push(
          `${path.relative(ROOT, file)}: "${original}" imported from "${spec}" is missing from ${path.relative(ROOT, info.target)}`,
        );
      }
    }
  }
}

if (issues.length > 0) {
  console.error(`Shared package export check FAILED (${issues.length} issue(s)):`);
  for (const issue of issues) {
    console.error(`  - ${issue}`);
  }
  process.exit(1);
}

console.log(
  `Shared package export check PASSED (${sourceFiles.length} source files across ${pkgDirs.length} packages).`,
);
