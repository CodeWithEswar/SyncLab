import { useState } from 'react';

import { Breadcrumb } from '@synclab/ui';
export default function Example() {
  const [, setPath] = useState('');
  return (
    <Breadcrumb
      items={[{ label: 'Projects', href: '/projects' }, { label: 'Atlas' }]}
      onNavigate={setPath}
    />
  );
}
