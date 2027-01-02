import { type ComponentProps } from 'react';

import { Heading } from '@synclab/ui';
export default function Example({
  level = 'section',
}: Pick<ComponentProps<typeof Heading>, 'level'>) {
  return (
    <Heading as="h3" level={level}>
      Device details
    </Heading>
  );
}
