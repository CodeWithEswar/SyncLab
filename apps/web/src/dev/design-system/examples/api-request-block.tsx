import { type ComponentProps } from 'react';

import { ApiRequestBlock } from '@synclab/ui';
export default function Example({
  method = 'GET',
}: Pick<ComponentProps<typeof ApiRequestBlock>, 'method'>) {
  return <ApiRequestBlock method={method} endpoint="/example/notes" />;
}
