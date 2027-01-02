import { type ComponentProps, useState } from 'react';
import { ProtocolFieldsEditor } from '../../../features/protocol-studio/ProtocolFieldsEditor';

export default function Example({
  readOnly = false,
}: Pick<ComponentProps<typeof ProtocolFieldsEditor>, 'readOnly'>) {
  const [text, setText] = useState(JSON.stringify({ version: 1, record: 'draft' }));
  return (
    <ProtocolFieldsEditor
      readOnly={readOnly}
      jsonText={text}
      onChangeJson={setText}
      validationResult={null}
    />
  );
}
