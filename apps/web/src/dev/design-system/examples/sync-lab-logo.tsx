import { type ComponentProps } from 'react';

import { SyncLabLogo } from '@synclab/ui';
export default function Example({
  size = 28,
  compact = false,
}: Pick<ComponentProps<typeof SyncLabLogo>, 'size'> &
  Pick<ComponentProps<typeof SyncLabLogo>, 'compact'>) {
  return <SyncLabLogo size={size} compact={compact} />;
}
