import { type ComponentProps } from 'react';
import { CodeBlock } from '@synclab/ui';

export default function Example({
  showLineNumbers = true,
  compact = false,
}: Pick<ComponentProps<typeof CodeBlock>, 'showLineNumbers'> &
  Pick<ComponentProps<typeof CodeBlock>, 'compact'>) {
  return (
    <div className="space-y-4">
      <CodeBlock
        language="typescript"
        filename="client.ts"
        code={`import { createSyncClient } from '@synclab/sdk';

const client = createSyncClient(config);
await client.initialize();`}
        showLineNumbers={showLineNumbers}
        highlightLines={[3]}
        allowLineNumbersToggle
        allowWrapToggle
        allowExpand
        compact={compact}
      />
      <CodeBlock
        variant="terminal"
        language="bash"
        code="pnpm exec turbo run build --filter=@synclab/sdk..."
        status={{
          title: 'Workspace command',
          description: 'Run from the repository root with pnpm installed.',
          tone: 'info',
        }}
        compact={compact}
      />
    </div>
  );
}
