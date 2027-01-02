import { TerminalBlock } from '@synclab/ui';

export default function Example() {
  return (
    <TerminalBlock
      command={'pnpm --filter @synclab/sdk \\\n  test'}
      output="Tests  19 passed (19)"
      exitCode={0}
      status={{
        title: 'Example output',
        description: 'Static reference output shown for layout documentation.',
        tone: 'info',
      }}
    />
  );
}
