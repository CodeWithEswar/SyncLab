import { type ComponentProps } from 'react';
import { ProjectQueueMetricGrid } from '../../../features/queue-studio/ProjectQueuePanels';

export default function Example({
  localOutboxCount = 1,
}: Pick<ComponentProps<typeof ProjectQueueMetricGrid>, 'localOutboxCount'>) {
  return (
    <ProjectQueueMetricGrid
      counts={{ total: 4, pending: 2, applied: 1, conflicted: 1, rejected: 0 }}
      cloudStatusLabelText="Example"
      localOutboxCount={localOutboxCount}
      localInboxCount={0}
      localStatusLabelText="Example"
    />
  );
}
