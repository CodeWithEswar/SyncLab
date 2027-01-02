import { type ComponentProps } from 'react';

import { TabsList, TabsTrigger, Tabs, TabsContent } from '@synclab/ui';
export default function Example({
  variant = 'segmented',
  disabled = false,
}: Pick<ComponentProps<typeof TabsList>, 'variant'> &
  Pick<ComponentProps<typeof TabsTrigger>, 'disabled'>) {
  return (
    <Tabs defaultValue="queue">
      <TabsList variant={variant} aria-label="View">
        <TabsTrigger value="queue">Queue</TabsTrigger>
        <TabsTrigger value="log" disabled={disabled}>
          Log
        </TabsTrigger>
      </TabsList>
      <TabsContent value="queue">No pending edits</TabsContent>
      <TabsContent value="log">No events</TabsContent>
    </Tabs>
  );
}
