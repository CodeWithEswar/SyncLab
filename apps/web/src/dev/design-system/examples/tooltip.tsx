import { type ComponentProps, useState } from 'react';

import { Tooltip, TooltipProvider, Button } from '@synclab/ui';
export default function Example({ side = 'top' }: Pick<ComponentProps<typeof Tooltip>, 'side'>) {
  const [pin, setPin] = useState(false);
  return (
    <TooltipProvider>
      <Tooltip content="Pin this view" side={side}>
        <Button aria-pressed={pin} onClick={() => setPin(!pin)}>
          {pin ? 'Unpin' : 'Pin'}
        </Button>
      </Tooltip>
    </TooltipProvider>
  );
}
