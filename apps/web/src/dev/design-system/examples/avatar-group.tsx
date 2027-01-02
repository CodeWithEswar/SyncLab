import { type ComponentProps } from 'react';

import { AvatarGroup } from '@synclab/ui';
export default function Example({
  size = 'default',
  max = 3,
}: Pick<ComponentProps<typeof AvatarGroup>, 'size'> &
  Pick<ComponentProps<typeof AvatarGroup>, 'max'>) {
  return (
    <AvatarGroup
      size={size}
      max={max}
      members={['Ada', 'Lin', 'Uma', 'Lee'].map((name) => ({ name, id: name }))}
    />
  );
}
