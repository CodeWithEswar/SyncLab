import { type ComponentProps } from 'react';

import { Spinner } from '@synclab/ui';
export default function Example({ size = 24 }: Pick<ComponentProps<typeof Spinner>, 'size'>) {
  return <Spinner size={size} label="Reading records" />;
}
