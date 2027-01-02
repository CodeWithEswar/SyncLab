import { type ComponentProps } from 'react';

import { MonoText } from '@synclab/ui';
export default function Example({
  tabular = true,
}: Pick<ComponentProps<typeof MonoText>, 'tabular'>) {
  return <MonoText tabular={tabular}>rev 0012 · 024 ms</MonoText>;
}
