import { type ComponentProps } from 'react';

import { RefreshIndicator } from '@synclab/ui';
export default function Example({
  active = true,
  compactOnMobile = false,
}: Pick<ComponentProps<typeof RefreshIndicator>, 'active'> &
  Pick<ComponentProps<typeof RefreshIndicator>, 'compactOnMobile'>) {
  return <RefreshIndicator active={active} compactOnMobile={compactOnMobile} />;
}
