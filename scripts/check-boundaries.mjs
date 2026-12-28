import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const WORKSPACE_GROUPS = ['apps', 'packages'];

const BROWSER_FORBIDDEN_IMPORTS = [
  /^node:/,
  /^fastify(\/|$)/,
  /^@fastify\//,
  /^better-sqlite3(\/|$)/,
  /^pg(\/|$)/,
  /^@synclab\/api(\/|$)/,
  /^@synclab\/postgres-adapter(\/|$)/,
  /^@synclab\/sqlite-adapter\/node(\/|$)/,
  /^@supabase\/service-role/,
];

const DEEP_IMPORT_PATTERN = /^@synclab\/[^/]+\/(src|dist)\//;

const SECRET_PATTERNS = [
  { name: 'Private key block', regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  {
    name: 'Hardcoded JWT-like secret assignment',
    regex: /SERVICE_ROLE_KEY\s*[:=]\s*['"]?eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/,
  },
  { name: 'AWS access key ID', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Live Stripe-style secret key', regex: /\bsk_live_[A-Za-z0-9]{16,}\b/ },
];

async function exists(path) {
  try {
    await readdir(path);
    return true;
  } catch {
    return false;
  }
}

async function listFiles(dir) {
  const results = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === '.turbo' ||
      entry.name === 'coverage'
    ) {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await listFiles(full)));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function extractImports(source) {
  const imports = [];
  const staticRe = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const dynamicRe = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  const requireRe = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

  for (const re of [staticRe, dynamicRe, requireRe]) {
    let match;
    while ((match = re.exec(source)) !== null) {
      if (match[1]) imports.push(match[1]);
    }
  }
  return imports;
}

function detectCycles(graph) {
  const cycles = [];
  const visiting = new Set();
  const visited = new Set();

  function dfs(node, stack) {
    if (visiting.has(node)) {
      const idx = stack.indexOf(node);
      cycles.push([...stack.slice(idx), node].join(' -> '));
      return;
    }
    if (visited.has(node)) return;
    visiting.add(node);
    stack.push(node);
    for (const dep of graph.get(node) ?? []) {
      if (graph.has(dep)) dfs(dep, stack);
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
  }

  for (const node of graph.keys()) {
    if (!visited.has(node)) dfs(node, []);
  }
  return cycles;
}

async function main() {
  const violations = [];
  const manifests = new Map();
  const depGraph = new Map();

  for (const group of WORKSPACE_GROUPS) {
    const groupDir = join(ROOT, group);
    if (!(await exists(groupDir))) continue;
    const entries = await readdir(groupDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const pkgDir = join(groupDir, entry.name);
      const pkgJsonPath = join(pkgDir, 'package.json');
      try {
        const pkgJson = JSON.parse(await readFile(pkgJsonPath, 'utf8'));
        manifests.set(pkgJson.name, { pkgDir, pkgJson, relDir: relative(ROOT, pkgDir) });
        const deps = new Set([
          ...Object.keys(pkgJson.dependencies ?? {}),
          ...Object.keys(pkgJson.devDependencies ?? {}),
          ...Object.keys(pkgJson.peerDependencies ?? {}),
        ]);
        depGraph.set(pkgJson.name, deps);
      } catch {
        // Ignore directories without package.json
      }
    }
  }

  // 1. Check circular workspace dependencies
  for (const cycle of detectCycles(depGraph)) {
    violations.push(`Circular workspace dependency detected: ${cycle}`);
  }

  // 2. Check imports & secrets inside workspace source files
  for (const [pkgName, { pkgDir }] of manifests.entries()) {
    const srcDir = join(pkgDir, 'src');
    const files = await listFiles(srcDir);
    const isBrowserPkg = pkgName === '@synclab/web' || pkgName === '@synclab/ui';

    for (const file of files) {
      if (!/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(file)) continue;
      const content = await readFile(file, 'utf8');
      const relFile = relative(ROOT, file);

      for (const specifier of extractImports(content)) {
        if (DEEP_IMPORT_PATTERN.test(specifier)) {
          violations.push(`Deep internal import in ${relFile}: "${specifier}"`);
        }
        if (isBrowserPkg && BROWSER_FORBIDDEN_IMPORTS.some((re) => re.test(specifier))) {
          violations.push(`Server-only import in browser package (${relFile}): "${specifier}"`);
        }
      }

      for (const pattern of SECRET_PATTERNS) {
        if (pattern.regex.test(content)) {
          violations.push(`Potential secret (${pattern.name}) in ${relFile}`);
        }
      }
    }
  }

  // 3. Check core/protocol/algorithms framework independence when they exist
  const purePackages = [
    '@synclab/core',
    '@synclab/protocol',
    '@synclab/algorithms',
    '@synclab/storage-contracts',
  ];
  const forbiddenPureDeps = [
    'react',
    'react-dom',
    'fastify',
    '@supabase/supabase-js',
    'better-sqlite3',
    'pg',
  ];
  for (const purePkg of purePackages) {
    const info = manifests.get(purePkg);
    if (!info) continue;
    for (const dep of depGraph.get(purePkg) ?? []) {
      if (forbiddenPureDeps.includes(dep)) {
        violations.push(`Framework coupling forbidden in ${purePkg}: depends on "${dep}"`);
      }
    }
  }

  if (violations.length > 0) {
    console.error('Boundary & hygiene check FAILED:');
    for (const violation of violations) {
      console.error(`  - ${violation}`);
    }
    process.exit(1);
  }

  console.log(
    `Boundary & hygiene check PASSED (${manifests.size} workspace packages verified, 0 violations).`,
  );
}

main().catch((error) => {
  console.error('Boundary check crashed:', error);
  process.exit(1);
});
