import { type ComponentProps } from 'react';

import { Separator } from '@synclab/ui';
export default function Example({
  orientation = 'horizontal',
  decorative = true,
}: Pick<ComponentProps<typeof Separator>, 'orientation'> &
  Pick<ComponentProps<typeof Separator>, 'decorative'>) {
  return (
    <Separator
      orientation={orientation}
      decorative={decorative}
      className={orientation === 'vertical' ? 'h-16' : ''}
    />
  );
}
