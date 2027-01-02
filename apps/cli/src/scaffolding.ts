import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { SDK_VERSION } from '@synclab/sdk';
import { type CliConfigV1 } from './contracts.js';
import { safeResolveDestination, safeJsonStringify } from './security.js';

export type ScaffoldTemplate = 'node' | 'browser' | 'minimal';

export interface ScaffoldResult {
  readonly destination: string;
  readonly template: ScaffoldTemplate;
  readonly dryRun: boolean;
  readonly files: readonly string[];
}

function buildTemplateFiles(
  name: string,
  template: ScaffoldTemplate,
): Readonly<Record<string, string>> {
  const cfg: CliConfigV1 = {
    schemaVersion: 1,
    project: { name },
    runtime: template,
    storage: { adapter: template === 'minimal' ? 'in-memory-non-durable' : 'sqlite' },
    transport: {
      adapter: template === 'minimal' ? 'none' : 'http',
      baseUrl: 'http://localhost:4000',
    },
  };

  const clientSource = [
    "import { z } from 'zod';",
    "import { createSyncClient, defineCollection } from '@synclab/sdk';",
    '',
    'export const taskSchema = z.object({',
    '  id: z.string().min(1),',
    '  title: z.string().min(1),',
    '  completed: z.boolean(),',
    '});',
    '',
    'export const tasks = defineCollection({',
    "  name: 'tasks',",
    '  schema: taskSchema,',
    '  schemaVersion: 1,',
    "  conflictPolicy: 'manual',",
    '});',
    '',
    'export { createSyncClient };',
    '',
  ].join('\n');

  const pkgJson = {
    name,
    version: '0.1.0',
    private: true,
    type: 'module',
    scripts: {
      start: 'node src/index.ts',
    },
    dependencies: {
      '@synclab/sdk': SDK_VERSION,
      zod: '^4.6.7',
    },
  };

  return {
    'synclab.config.json': `${safeJsonStringify(cfg)}\n`,
    'package.json': `${safeJsonStringify(pkgJson)}\n`,
    '.env.example': 'SYNCLAB_API_URL=http://localhost:4000\n',
    '.gitignore': 'node_modules/\ndist/\n.env\n.env.local\n*.sqlite\n',
    'src/client.ts': clientSource,
    'src/index.ts': [
      "import {createSyncClient,tasks} from './client.ts';",
      "import {createInMemoryStorageAdapter,createMockTransportAdapter} from '@synclab/sdk/testing';",
      "const client=createSyncClient({workspaceId:'demo',projectId:'tasks',replicaId:'local',collections:[tasks],storage:createInMemoryStorageAdapter(),transport:createMockTransportAdapter()});",
      'try {',
      '  await client.initialize();',
      "  await client.collection('tasks').create({id:crypto.randomUUID(),title:'Offline draft',completed:false});",
      '  const result=await client.sync();',
      "  if(result.acknowledgedCount!==1) throw new Error('Missing test receipt');",
      "  console.log('Temporary memory demo completed with one mock receipt.');",
      '} finally {await client.dispose();}',
      '',
    ].join('\n'),
    'README.md': `# ${name}\n\nScaffolded by \`@synclab/cli\` (${template} template). Run pnpm start with Node 24 after linking the private SDK and its dependencies. The smoke test uses temporary memory and a mock transport. The configuration file describes your target adapters. See /sdk/examples for the SQLite client.\n`,
  };
}

/**
 * Scaffolds a new SyncLab starter project safely (`CLI-016`, `CLI-017`).
 * Refuses path traversal, unsafe names, and silent overwrites of existing directories.
 */
export function scaffoldProject(input: {
  readonly rootDir: string;
  readonly name: string;
  readonly template: ScaffoldTemplate;
  readonly dryRun?: boolean;
}): ScaffoldResult {
  const destination = safeResolveDestination(input.rootDir, input.name);
  if (existsSync(destination)) {
    throw new Error(`Destination "${destination}" already exists. Refusing to overwrite.`);
  }
  const files = buildTemplateFiles(input.name, input.template);
  const relPaths = Object.keys(files);

  if (!input.dryRun) {
    for (const [relPath, contents] of Object.entries(files)) {
      const target = join(destination, relPath);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, contents, { encoding: 'utf8', flag: 'wx' });
    }
  }

  return {
    destination,
    template: input.template,
    dryRun: Boolean(input.dryRun),
    files: relPaths,
  };
}
