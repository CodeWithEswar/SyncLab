import { type ComponentProps } from 'react';

import { Surface } from '@synclab/ui';
export default function Example({
  elevation = 'surface',
}: Pick<ComponentProps<typeof Surface>, 'elevation'>) {
  return (
    <Surface elevation={elevation} className="p-5">
      Replica summary
    </Surface>
  );
}
