import { type ComponentProps } from 'react';

import { MaintenanceState } from '@synclab/ui';
export default function Example({
  scope = 'inline',
}: Pick<ComponentProps<typeof MaintenanceState>, 'scope'>) {
  return <MaintenanceState scope={scope} />;
}
