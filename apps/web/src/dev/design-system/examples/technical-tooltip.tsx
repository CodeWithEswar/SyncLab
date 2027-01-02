import { useState } from 'react';

import { TechnicalTooltip, Button } from '@synclab/ui';
export default function Example() {
  const [show, setShow] = useState(true);
  return (
    <TechnicalTooltip label="Revision" detail="Record version">
      <Button variant="ghost" onClick={() => setShow(!show)}>
        Revision {show ? '4' : ''}
      </Button>
    </TechnicalTooltip>
  );
}
