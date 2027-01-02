import { type ComponentProps } from 'react';

import { DrawerContent, Drawer, DrawerTrigger, Button, DrawerClose } from '@synclab/ui';
export default function Example({
  side = 'right',
}: Pick<ComponentProps<typeof DrawerContent>, 'side'>) {
  return (
    <Drawer>
      <DrawerTrigger asChild>
        <Button>Inspect record</Button>
      </DrawerTrigger>
      <DrawerContent title="Record details" description="Illustrative revision" side={side}>
        <p>Revision 4</p>
        <DrawerClose asChild>
          <Button variant="secondary">Done</Button>
        </DrawerClose>
      </DrawerContent>
    </Drawer>
  );
}
