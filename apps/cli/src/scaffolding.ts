import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CLI_VERSION, type CliConfigV1 } from './contracts.js';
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
    "  conflictPolicy: 'three-way-merge',",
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
      start: 'node src/index.js',
    },
    dependencies: {
      '@synclab/sdk': CLI_VERSION,
      zod: '^4.6.7',
    },
  };

  return {
    'synclab.config.json': `${safeJsonStringify(cfg)}\n`,
    'package.json': `${safeJsonStringify(pkgJson)}\n`,
    '.env.example': 'SYNCLAB_API_URL=http://localhost:4000\n',
    '.gitignore': 'node_modules/\ndist/\n.env\n.env.local\n*.sqlite\n',
    'src/client.ts': clientSource,
    'README.md': `# ${name}\n\nScaffolded by \`@synclab/cli\` (${template} template). Zero secrets included.\n`,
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
