import { type ComponentProps } from 'react';

import { Icon } from '@synclab/ui';
export default function Example({
  name = 'syncArrows',
  size = 24,
}: Pick<ComponentProps<typeof Icon>, 'name'> & Pick<ComponentProps<typeof Icon>, 'size'>) {
  return <Icon name={name} size={size} label={name} />;
}
