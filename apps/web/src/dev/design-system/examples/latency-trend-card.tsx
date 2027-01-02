import { type ComponentProps } from 'react';
import { LatencyTrendCard } from '../../../features/observability/ObservabilityCharts';

import { Stack, Text } from '@synclab/ui';
export default function Example({
  loading = false,
}: Pick<ComponentProps<typeof LatencyTrendCard>, 'loading'>) {
  const series = [18, 32, 24].map((latencyMs, i) => ({
    latencyMs,
    timestamp: new Date(Date.UTC(2026, 0, 1, i)).toISOString(),
    status: 'operational' as const,
  }));
  return (
    <Stack>
      <LatencyTrendCard
        apiSeries={series}
        dbSeries={[]}
        range="24h"
        windowLabel="Illustrative day"
        loading={loading}
      />
      <Text>API samples in order, 18 ms, 32 ms and 24 ms. Database samples unavailable.</Text>
    </Stack>
  );
}
