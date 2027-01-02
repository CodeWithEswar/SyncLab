import { useState } from 'react';

import { Button, CommandDialog } from '@synclab/ui';
export default function Example() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('List');
  return (
    <>
      <Button onClick={() => setOpen(true)}>Search commands</Button>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        items={['List', 'Grid'].map((label) => ({
          id: label,
          label,
          onSelect: () => setMode(label),
        }))}
      />
      <output>{mode}</output>
    </>
  );
}
