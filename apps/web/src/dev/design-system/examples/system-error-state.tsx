import { type ComponentProps } from 'react';

import { SystemErrorState } from '@synclab/ui';
export default function Example({
  scope = 'inline',
}: Pick<ComponentProps<typeof SystemErrorState>, 'scope'>) {
  return <SystemErrorState scope={scope} />;
}
