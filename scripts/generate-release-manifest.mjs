import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.resolve(relPath), 'utf8'));
}

function sha256File(relPath) {
  const full = path.resolve(relPath);
  if (!fs.existsSync(full)) return null;
  const buf = fs.readFileSync(full);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function safeGitCommit() {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

const rootPkg = readJson('package.json');
const webPkg = readJson('apps/web/package.json');
const apiPkg = readJson('apps/api/package.json');
const sdkPkg = readJson('packages/sdk/package.json');
const cliPkg = readJson('apps/cli/package.json');
const reactPkg = readJson('packages/react/package.json');

const migrations = fs.existsSync('supabase/migrations')
  ? fs
      .readdirSync('supabase/migrations')
      .filter((f) => f.endsWith('.sql'))
      .sort()
  : [];

const manifest = {
  manifestVersion: 1,
  releaseStatus: 'prepared_local_not_deployed',
  generatedAt: new Date().toISOString(),
  gitCommit: safeGitCommit(),
  nodeVersion: process.version,
  protocolVersion: 'sync/v1',
  versions: {
    monorepo: rootPkg.version,
    web: webPkg.version,
    api: apiPkg.version,
    sdk: sdkPkg.version,
    cli: cliPkg.version,
    react: reactPkg.version,
  },
  publicPackagesPublished: false,
  migrationCount: migrations.length,
  latestLocalMigration: migrations.at(-1) ?? null,
  artifacts: {
    webIndexHtmlSha256: sha256File('apps/web/dist/index.html'),
    apiServerJsSha256: sha256File('apps/api/dist/server.js'),
  },
};

console.log(JSON.stringify(manifest, null, 2));
