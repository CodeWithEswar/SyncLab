import { type ComponentProps } from 'react';

import { OfflineState } from '@synclab/ui';
export default function Example({
  variant = 'banner',
  reconnecting = false,
}: Pick<ComponentProps<typeof OfflineState>, 'variant'> &
  Pick<ComponentProps<typeof OfflineState>, 'reconnecting'>) {
  return <OfflineState variant={variant} reconnecting={reconnecting} />;
}
