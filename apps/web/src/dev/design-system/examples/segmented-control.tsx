import { useState } from 'react';

import { SegmentedControl } from '@synclab/ui';
export default function Example() {
  const [view, setView] = useState('List');
  return (
    <SegmentedControl
      aria-label="Layout"
      options={['Grid', 'List'].map((label) => ({ label, value: label }))}
      value={view}
      onValueChange={setView}
    />
  );
}
