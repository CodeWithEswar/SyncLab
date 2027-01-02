import { type ComponentProps } from 'react';

import { Collapsible, CollapsibleTrigger, Button, CollapsibleContent } from '@synclab/ui';
export default function Example({
  disabled = false,
}: Pick<ComponentProps<typeof Collapsible>, 'disabled'>) {
  return (
    <Collapsible disabled={disabled}>
      <CollapsibleTrigger asChild>
        <Button variant="outline">Revision history</Button>
      </CollapsibleTrigger>
      <CollapsibleContent>Revision 2 replaced revision 1.</CollapsibleContent>
    </Collapsible>
  );
}
