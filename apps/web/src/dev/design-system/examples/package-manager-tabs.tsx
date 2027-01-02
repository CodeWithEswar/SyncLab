import { PackageManagerTabs } from '@synclab/ui';

export default function Example() {
  return (
    <PackageManagerTabs
      commands={{
        pnpm: 'pnpm add @synclab/sdk',
        npm: 'npm install @synclab/sdk',
        yarn: 'yarn add @synclab/sdk',
        bun: 'bun add @synclab/sdk',
      }}
      status={{
        title: 'Package not published',
        description: 'Future registry reference only. Use repository workspace commands today.',
        tone: 'warning',
      }}
    />
  );
}
