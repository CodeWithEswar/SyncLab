import { type ComponentProps } from 'react';

import { ByteSizeDisplay, DurationDisplay, Inline } from '@synclab/ui';
export default function Example({
  bytes = 4096,
  ms = 250,
}: Pick<ComponentProps<typeof ByteSizeDisplay>, 'bytes'> &
  Pick<ComponentProps<typeof DurationDisplay>, 'ms'>) {
  return (
    <Inline>
      <ByteSizeDisplay bytes={bytes} />
      <DurationDisplay ms={ms} />
    </Inline>
  );
}
