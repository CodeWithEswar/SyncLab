import { type ComponentProps } from 'react';

import { ProjectAvatar } from '@synclab/ui';
export default function Example({
  size = 'xl',
}: Pick<ComponentProps<typeof ProjectAvatar>, 'size'>) {
  return <ProjectAvatar name="Field notes" size={size} />;
}
