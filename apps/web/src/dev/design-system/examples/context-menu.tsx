import { useState } from 'react';

import {
  ContextMenu,
  ContextMenuTrigger,
  Button,
  ContextMenuContent,
  ContextMenuItem,
} from '@synclab/ui';
export default function Example() {
  const [pin, setPin] = useState(false);
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <Button variant="secondary" onClick={() => setPin(!pin)}>
          {pin ? 'Unpin' : 'Pin'} record
        </Button>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={() => setPin(!pin)}>Toggle pin</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
