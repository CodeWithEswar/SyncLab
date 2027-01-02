import { type ComponentProps } from 'react';

import { CodeTabs } from '@synclab/ui';
export default function Example({
  allowExpand = false,
}: Pick<ComponentProps<typeof CodeTabs>, 'allowExpand'>) {
  return (
    <CodeTabs
      allowExpand={allowExpand}
      items={['one', 'two'].map((id) => ({
        id,
        label: id,
        code: JSON.stringify({ id }),
        language: 'json',
      }))}
    />
  );
}
