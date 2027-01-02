import { useState } from 'react';

import { ErrorState } from '@synclab/ui';
export default function Example() {
  const [count, setCount] = useState(0);
  return (
    <>
      <ErrorState
        title="Preview unavailable"
        description="Try reading the example again."
        onRetry={() => setCount(count + 1)}
      />
      <output>Attempts {count}</output>
    </>
  );
}
