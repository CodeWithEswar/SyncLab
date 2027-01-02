import { type ComponentProps } from 'react';

import { WorkspaceAvatar } from '@synclab/ui';
export default function Example({
  size = 'xl',
  variant = 'generated',
}: Pick<ComponentProps<typeof WorkspaceAvatar>, 'size'> &
  Pick<ComponentProps<typeof WorkspaceAvatar>, 'variant'>) {
  return <WorkspaceAvatar name="Field notes" size={size} variant={variant} />;
}
