import { type ComponentProps } from 'react';

import { PopoverContent, Popover, PopoverTrigger, Button, Checkbox } from '@synclab/ui';
export default function Example({
  align = 'center',
}: Pick<ComponentProps<typeof PopoverContent>, 'align'>) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">View options</Button>
      </PopoverTrigger>
      <PopoverContent align={align}>
        <label>
          <Checkbox /> Show revisions
        </label>
      </PopoverContent>
    </Popover>
  );
}
