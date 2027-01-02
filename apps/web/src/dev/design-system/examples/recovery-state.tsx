import { type ComponentProps } from 'react';

import { RecoveryState } from '@synclab/ui';
export default function Example({
  variant = 'quota-exceeded',
}: Pick<ComponentProps<typeof RecoveryState>, 'variant'>) {
  return <RecoveryState variant={variant} />;
}
