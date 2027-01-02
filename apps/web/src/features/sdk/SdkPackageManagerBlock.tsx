import { SDK_PACKAGE } from '@synclab/sdk';
import { PackageManagerTabs, type CodeStatusInfo } from '@synclab/ui';

const STORAGE_KEY = 'synclab.docs.pkgManager';

/**
 * Thin SDK wrapper around the shared `@synclab/ui` PackageManagerTabs component.
 * Derives publication status strictly from verified `SDK_PACKAGE.private` metadata.
 */
export function SdkPackageManagerBlock({
  packageName,
  isPrivate = Boolean(SDK_PACKAGE.private),
  repositoryHref = '#repository',
}: {
  readonly packageName: string;
  readonly isPrivate?: boolean;
  readonly repositoryHref?: string;
}) {
  const status: CodeStatusInfo = isPrivate
    ? {
        title: 'Package not published',
        description:
          'SyncLab is currently a private prerelease. Use the repository installation instructions until a registry release is available.',
        tone: 'warning',
        href: repositoryHref,
        hrefLabel: 'Repository installation',
      }
    : {
        title: 'Published package',
        description: `${packageName} v${SDK_PACKAGE.version} is available from the configured package registry.`,
        tone: 'info',
      };

  return (
    <PackageManagerTabs
      storageKey={STORAGE_KEY}
      status={status}
      commands={{
        pnpm: `pnpm add ${packageName}`,
        npm: `npm install ${packageName}`,
        yarn: `yarn add ${packageName}`,
        bun: `bun add ${packageName}`,
      }}
    />
  );
}
