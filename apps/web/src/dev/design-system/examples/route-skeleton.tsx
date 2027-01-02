import { type ComponentProps } from 'react';

import { RouteSkeleton } from '@synclab/ui';
export default function Example({
  variant = 'overview',
}: Pick<ComponentProps<typeof RouteSkeleton>, 'variant'>) {
  return <RouteSkeleton variant={variant} />;
}
