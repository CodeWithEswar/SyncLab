import { type ComponentProps, useState } from 'react';

import { AlertDialogContent, AlertDialog, AlertDialogTrigger, Button } from '@synclab/ui';
export default function Example({
  destructive = true,
}: Pick<ComponentProps<typeof AlertDialogContent>, 'destructive'>) {
  const [removed, setRemoved] = useState(false);
  return (
    <>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="destructive">Remove draft</Button>
        </AlertDialogTrigger>
        <AlertDialogContent
          destructive={destructive}
          title="Remove draft?"
          description="Only the local example will change."
          confirmLabel="Remove"
          onConfirm={() => setRemoved(true)}
        />
      </AlertDialog>
      {removed && <output>Draft removed</output>}
    </>
  );
}
