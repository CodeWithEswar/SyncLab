// Run via pnpm exec node scripts/verify-sdk-consumer.mjs after building the package graph.
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
const pnpm = process.env.npm_execpath;
assert(pnpm, 'Invoke via pnpm exec node');
const dir = mkdtempSync(join(tmpdir(), 'synclab-consumer-'));
const run = (args, cwd = dir) => execFileSync(pnpm, args, { cwd, stdio: 'inherit' });
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const exact = (pkg, source = 'packages/sdk') =>
  read(join(source, 'node_modules', pkg, 'package.json')).version;
const overrides = {};
try {
  for (const name of [
    'algorithms',
    'permissions',
    'protocol',
    'storage-contracts',
    'core',
    'sqlite-adapter',
    'sdk',
    'react',
    'cli',
  ]) {
    const cwd = resolve(name === 'cli' ? 'apps' : 'packages', name);
    const manifest = read(join(cwd, 'package.json'));
    run(['pack', '--pack-destination', dir], cwd);
    const file = readdirSync(dir).find(
      (f) => f === 'synclab-' + name + '-' + manifest.version + '.tgz',
    );
    assert(file);
    const contents = execFileSync('tar', ['-tf', file], { cwd: dir, encoding: 'utf8' }).split(
      /\r?\n/,
    );
    const packed = JSON.parse(
      execFileSync('tar', ['-xOf', file, 'package/package.json'], { cwd: dir, encoding: 'utf8' }),
    );
    for (const ref of Object.values(packed.dependencies ?? {})) assert(!ref.includes('workspace:'));
    for (const exp of Object.values(packed.exports))
      for (const ref of Object.values(exp))
        assert(contents.includes('package/' + ref.slice(2)), ref);
    if (name === 'sdk') {
      assert(packed.private);
      assert(!contents.some((f) => /\.test\.|\.env|\/src\//.test(f)));
      console.log('SDK tarball', file, contents.filter(Boolean).length, 'files');
    }
    overrides[manifest.name] = 'file:./' + file;
  }
  const dependencies = {
    ...overrides,
    zod: exact('zod'),
    '@supabase/supabase-js': exact('@supabase/supabase-js', 'apps/web'),
    react: exact('react', 'packages/react'),
    'react-dom': exact('react-dom', 'packages/react'),
    '@types/react': exact('@types/react', 'packages/react'),
    '@types/node': exact('@types/node', '.'),
    typescript: exact('typescript'),
  };
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify(
      {
        name: 'synclab-private-starter',
        private: true,
        type: 'module',
        scripts: { start: 'tsc -p tsconfig.json && node quick-start.js && node smoke.mjs' },
        dependencies,
      },
      null,
      2,
    ),
  );
  writeFileSync(join(dir, 'pnpm-workspace.yaml'), 'overrides: ' + JSON.stringify(overrides) + '\n');
  run(['install', '--prefer-offline', '--ignore-scripts']);
  for (const file of ['quick-start.ts', 'node-example.ts', 'react-example.tsx'])
    copyFileSync('apps/web/src/features/sdk/' + file, join(dir, file));
  writeFileSync(
    join(dir, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        exactOptionalPropertyTypes: true,
        module: 'NodeNext',
        target: 'ES2023',
        jsx: 'react-jsx',
      },
    }),
  );

  writeFileSync(
    join(dir, 'smoke.mjs'),
    `
 import assert from 'node:assert/strict';
 import {SDK_PACKAGE,defineCollection} from '@synclab/sdk';
 import {z} from 'zod';
 import {createNodeSyncClient} from '@synclab/sdk/node';
 import {renderToString} from 'react-dom/server';
 import {createElement} from 'react';
 import {connect,connectSupabase} from './node-example.js';
 import {createClient} from '@supabase/supabase-js';
 import {TaskView} from './react-example.js';
 for(const entry of SDK_PACKAGE.entries)await import('@synclab/sdk'+entry.slice(1));
 const id=()=>crypto.randomUUID();
 const config={workspaceId:id(),projectId:id(),accountId:id(),replicaId:id(),rootDir:'.',collections:[defineCollection({name:'tasks',schema:z.object({id:z.string(),title:z.string()}),schemaVersion:1,conflictPolicy:'manual'})],collectionIds:{tasks:id()},policy:()=>({role:null,authState:'guest-local'})};
 const signedOut=createClient('https://example.invalid','example-publishable',{auth:{persistSession:false,autoRefreshToken:false}});
 await assert.rejects(connectSupabase(config,'https://sync.example.invalid',signedOut,()=>false,()=>{}),/Verify the active account/);
 const connected=connect({...config,replicaId:id()},'https://sync.example.invalid',{getAccessToken:async()=>null},()=>false);
 await connected.initialize();
 await assert.rejects(connected.pull(),{code:'AUTHENTICATION_REQUIRED'});
 await connected.dispose();
 const a=createNodeSyncClient(config);
 assert(renderToString(createElement(TaskView,{client:a})).includes('Loading'));
 await a.initialize();
 await a.collection('tasks').create({id:id(),title:'Local'});
 await assert.rejects(a.sync(),{code:'STORAGE_CAPABILITY_MISSING'});
 await a.dispose();
 const b=createNodeSyncClient(config);await b.initialize();
 assert.equal((await b.getStatus()).pendingCount,1);
 await b.dispose();
 console.log('SyncLab private starter passed. Memory sync and a durable SQLite restart were verified locally.');
 `,
  );
  run(['start']);
  const cli = join(dir, 'node_modules', '@synclab', 'cli', 'dist', 'bin', 'synclab.js');
  execFileSync(process.execPath, [cli, 'init', 'sdk-demo', '--template', 'node'], {
    cwd: dir,
    stdio: 'inherit',
  });
  execFileSync(process.execPath, ['src/index.ts'], {
    cwd: join(dir, 'sdk-demo'),
    stdio: 'inherit',
  });
  console.log('Isolated ESM, declarations, examples, SSR and SQLite restart PASS');
  if (process.argv.includes('--starter')) {
    const parent = resolve('tmp');
    mkdirSync(parent, { recursive: true });
    const output = mkdtempSync(join(parent, 'synclab-private-starter-'));
    for (const name of [
      ...Object.values(overrides).map((v) => v.slice('file:./'.length)),
      'package.json',
      'pnpm-workspace.yaml',
      'pnpm-lock.yaml',
      'tsconfig.json',
      'quick-start.ts',
      'node-example.ts',
      'react-example.tsx',
      'smoke.mjs',
    ]) {
      copyFileSync(join(dir, name), join(output, name));
    }
    writeFileSync(
      join(output, 'README.md'),
      [
        '# SyncLab private starter',
        '',
        'Use Node 24 and pnpm 12. Extract into a new private folder outside any existing workspace.',
        '',
        '```sh',
        'pnpm install --frozen-lockfile --ignore-scripts',
        'pnpm start',
        '```',
        '',
        'The local tarballs supply the unpublished SyncLab packages. External dependencies require registry access or a warm pnpm cache. Keep the archives beside the manifest.',
        '',
        'The start command checks the TypeScript examples, runs a memory client with mock receipts, renders a React component on the server and verifies a SQLite record survives a reopen. It creates sample SQLite files in this directory. No live credentials are needed.',
        '',
        'Use quick-start.ts to explore the API. node-example.ts exports connect and connectSupabase for a trusted session and a registered test project. Pass a user-scoped Supabase client with a publishable key to connectSupabase. It verifies the account, starts the client and pulls on Realtime signals. Dispose the returned client on teardown. It requires a scoped account, device, workspace, project and tasks collection. Run pnpm exec synclab doctor --format json for local diagnostics.',
        '',
        'Private prerelease for development and integration testing. Use your own registered project, verified session and active device for connected sync. The starter runs locally. Keep local test files private. Do not publish these archives.',
      ].join('\n') + '\n',
    );
    console.log('Starter directory', output);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
