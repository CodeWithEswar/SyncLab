import { type ComponentProps } from 'react';

import { Avatar } from '@synclab/ui';
export default function Example({
  size = 'lg',
  variant = 'initials',
}: Pick<ComponentProps<typeof Avatar>, 'size'> & Pick<ComponentProps<typeof Avatar>, 'variant'>) {
  return <Avatar name="Ari Chen" size={size} variant={variant} />;
}
