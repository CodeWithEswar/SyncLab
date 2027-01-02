import { type ComponentProps } from 'react';

import { UnavailableState } from '@synclab/ui';
export default function Example({
  scope = 'inline',
}: Pick<ComponentProps<typeof UnavailableState>, 'scope'>) {
  return <UnavailableState scope={scope} />;
}
