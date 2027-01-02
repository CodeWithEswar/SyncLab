import { type ComponentProps } from 'react';

import { Alert } from '@synclab/ui';
export default function Example({ tone = 'info' }: Pick<ComponentProps<typeof Alert>, 'tone'>) {
  return <Alert tone={tone} title="Local copy" description="Review changes before sending." />;
}
