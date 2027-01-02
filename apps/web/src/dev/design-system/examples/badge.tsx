import { type ComponentProps } from 'react';

import { Badge } from '@synclab/ui';
export default function Example({
  tone = 'success',
  size = 'md',
  dot = true,
}: Pick<ComponentProps<typeof Badge>, 'tone'> &
  Pick<ComponentProps<typeof Badge>, 'size'> &
  Pick<ComponentProps<typeof Badge>, 'dot'>) {
  return (
    <Badge tone={tone} size={size} dot={dot}>
      {tone}
    </Badge>
  );
}
