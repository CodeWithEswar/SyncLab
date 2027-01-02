import { type ComponentProps, useState } from 'react';

import { CodeEditor } from '@synclab/ui';
export default function Example({
  readOnly = false,
}: Pick<ComponentProps<typeof CodeEditor>, 'readOnly'>) {
  const [text, setText] = useState('const revision = 4');
  return (
    <CodeEditor
      value={text}
      onChange={setText}
      language="typescript"
      readOnly={readOnly}
      height={220}
    />
  );
}
