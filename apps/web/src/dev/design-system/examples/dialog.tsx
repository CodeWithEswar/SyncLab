import { type ComponentProps } from 'react';

import { DialogContent, Dialog, DialogTrigger, Button, DialogClose } from '@synclab/ui';
export default function Example({
  hideCloseButton = false,
}: Pick<ComponentProps<typeof DialogContent>, 'hideCloseButton'>) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Inspect record</Button>
      </DialogTrigger>
      <DialogContent
        title="Record details"
        description="Illustrative revision"
        hideCloseButton={hideCloseButton}
      >
        <p>Revision 4</p>
        <DialogClose asChild>
          <Button variant="secondary">Done</Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
