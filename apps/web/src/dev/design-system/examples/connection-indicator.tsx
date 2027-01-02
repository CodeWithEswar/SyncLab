import { type ComponentProps } from 'react';

import { ConnectionIndicator, Inline, ConnectionStatus } from '@synclab/ui';
export default function Example({
  connected = true,
}: Pick<ComponentProps<typeof ConnectionIndicator>, 'connected'>) {
  return (
    <Inline>
      <ConnectionIndicator connected={connected} />
      <ConnectionStatus connected={connected} />
    </Inline>
  );
}
