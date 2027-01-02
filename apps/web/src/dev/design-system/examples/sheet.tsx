import { type ComponentProps } from 'react';

import { SheetContent, Sheet, SheetTrigger, Button, SheetClose } from '@synclab/ui';
export default function Example({
  side = 'right',
}: Pick<ComponentProps<typeof SheetContent>, 'side'>) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button>Inspect record</Button>
      </SheetTrigger>
      <SheetContent title="Record details" description="Illustrative revision" side={side}>
        <p>Revision 4</p>
        <SheetClose asChild>
          <Button variant="secondary">Done</Button>
        </SheetClose>
      </SheetContent>
    </Sheet>
  );
}
