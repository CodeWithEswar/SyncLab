import { type ComponentProps } from 'react';

import { SystemStateIllustration } from '@synclab/ui';
export default function Example({
  kind = 'empty-devices',
  size = 'sm',
}: Pick<ComponentProps<typeof SystemStateIllustration>, 'kind'> &
  Pick<ComponentProps<typeof SystemStateIllustration>, 'size'>) {
  return <SystemStateIllustration kind={kind} size={size} playing={false} />;
}
