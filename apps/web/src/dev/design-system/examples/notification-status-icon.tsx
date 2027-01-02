import { type ComponentProps } from 'react';
import { NotificationStatusIcon } from '../../../features/notifications/NotificationResourceAvatar';

import { Inline } from '@synclab/ui';
export default function Example({
  severity = 'attention',
}: Pick<ComponentProps<typeof NotificationStatusIcon>, 'severity'>) {
  return (
    <Inline>
      <NotificationStatusIcon severity={severity} />
      {severity}
    </Inline>
  );
}
