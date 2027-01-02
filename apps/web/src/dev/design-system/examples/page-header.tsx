import { useState } from 'react';
import { PageHeader } from '../../../layouts/page-layout/PageLayout';

import { Button } from '@synclab/ui';
export default function Example() {
  const [grid, setGrid] = useState(false);
  return (
    <PageHeader
      title="Devices"
      description="Example replicas"
      actions={
        <Button size="sm" onClick={() => setGrid(!grid)}>
          {grid ? 'List' : 'Grid'}
        </Button>
      }
    />
  );
}
