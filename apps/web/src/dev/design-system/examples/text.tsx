import { type ComponentProps } from 'react';

import { Text } from '@synclab/ui';
export default function Example({
  tone = 'default',
  size = 'default',
}: Pick<ComponentProps<typeof Text>, 'tone'> & Pick<ComponentProps<typeof Text>, 'size'>) {
  return (
    <Text size={size} tone={tone}>
      Local changes are ready.
    </Text>
  );
}
