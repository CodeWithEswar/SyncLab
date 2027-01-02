import { type ComponentProps } from 'react';

import { SystemLoadingState } from '@synclab/ui';
export default function Example({
  compact = true,
}: Pick<ComponentProps<typeof SystemLoadingState>, 'compact'>) {
  return <SystemLoadingState compact={compact} />;
}
