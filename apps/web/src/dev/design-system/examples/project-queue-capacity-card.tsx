import { type ComponentProps, useState } from 'react';
import { ProjectQueueCapacityCard } from '../../../features/queue-studio/ProjectQueuePanels';

import { Stack } from '@synclab/ui';
export default function Example({
  cloudCount = 5,
}: Pick<ComponentProps<typeof ProjectQueueCapacityCard>, 'cloudCount'>) {
  const [details, setDetails] = useState(false);
  return (
    <Stack>
      <ProjectQueueCapacityCard
        cloudCount={cloudCount}
        localOutboxCount={1}
        localInboxCount={2}
        deviceCount={2}
        schemaVersion={null}
        onOpenLocalStorage={() => setDetails(true)}
      />
      {details && <output>Local example · 1 outgoing and 2 incoming</output>}
    </Stack>
  );
}
