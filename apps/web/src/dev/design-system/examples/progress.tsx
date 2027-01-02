import { type ComponentProps } from 'react';

import { Progress } from '@synclab/ui';
export default function Example({ value = 65 }: Pick<ComponentProps<typeof Progress>, 'value'>) {
  return <Progress label="Records inspected" value={value} />;
}
