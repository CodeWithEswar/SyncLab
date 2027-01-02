import { type ComponentProps } from 'react';

import { ContextualEmptyState } from '@synclab/ui';
export default function Example({
  domain = 'devices',
}: Pick<ComponentProps<typeof ContextualEmptyState>, 'domain'>) {
  return <ContextualEmptyState domain={domain} />;
}
