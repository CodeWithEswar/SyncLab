import { KeyValueList } from '@synclab/ui';
export default function Example() {
  return (
    <KeyValueList
      items={[
        { label: 'Record', value: 'item-42', mono: true },
        { label: 'Revision', value: 4 },
      ]}
    />
  );
}
