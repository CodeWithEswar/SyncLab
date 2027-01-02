import { type ComponentProps } from 'react';

import { NotFoundState } from '@synclab/ui';
export default function Example({
  scope = 'inline',
}: Pick<ComponentProps<typeof NotFoundState>, 'scope'>) {
  return <NotFoundState scope={scope} />;
}
