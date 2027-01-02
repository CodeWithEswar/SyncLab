import { type ComponentProps } from 'react';

import { Stack, Inline, Badge, Text } from '@synclab/ui';
export default function Example({ gap = 4 }: Pick<ComponentProps<typeof Stack>, 'gap'>) {
  return (
    <Stack gap={gap}>
      <Inline>
        <Badge>Local</Badge>
        <Badge>Remote</Badge>
      </Inline>
      <Text>Review both revisions.</Text>
    </Stack>
  );
}
