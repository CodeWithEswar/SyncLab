import { type ComponentProps } from 'react';

import { SystemState } from '@synclab/ui';
export default function Example({
  scope = 'inline',
}: Pick<ComponentProps<typeof SystemState>, 'scope'>) {
  return (
    <SystemState title="Draft ready" description="Local edits can be inspected." scope={scope} />
  );
}
