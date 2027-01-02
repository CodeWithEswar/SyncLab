import { type ComponentProps } from 'react';

import { ForbiddenState } from '@synclab/ui';
export default function Example({
  scope = 'inline',
}: Pick<ComponentProps<typeof ForbiddenState>, 'scope'>) {
  return <ForbiddenState scope={scope} />;
}
