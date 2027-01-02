import { type ComponentProps } from 'react';

import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@synclab/ui';
export default function Example({
  direction = 'horizontal',
}: Pick<ComponentProps<typeof ResizablePanelGroup>, 'direction'>) {
  return (
    <ResizablePanelGroup direction={direction} className="min-h-32">
      <ResizablePanel minSize={20}>Records</ResizablePanel>
      <ResizableHandle withGrip />
      <ResizablePanel minSize={20}>Details</ResizablePanel>
    </ResizablePanelGroup>
  );
}
