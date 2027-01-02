import { type ComponentProps } from 'react';

import { StatusIndicator } from '@synclab/ui';
export default function Example({
  state = 'pending',
  showLabel = true,
}: Pick<ComponentProps<typeof StatusIndicator>, 'state'> &
  Pick<ComponentProps<typeof StatusIndicator>, 'showLabel'>) {
  return <StatusIndicator state={state} showLabel={showLabel} />;
}
