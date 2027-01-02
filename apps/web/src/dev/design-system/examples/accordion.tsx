import { type ComponentProps } from 'react';

import { Accordion } from '@synclab/ui';
export default function Example({
  variant = 'settings',
}: Pick<ComponentProps<typeof Accordion>, 'variant'>) {
  return (
    <Accordion title="Retry policy" variant={variant}>
      Retry only known transient failures.
    </Accordion>
  );
}
