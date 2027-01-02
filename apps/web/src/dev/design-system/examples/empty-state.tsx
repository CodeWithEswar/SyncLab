import { type ComponentProps } from 'react';

import { EmptyState } from '@synclab/ui';
export default function Example({
  icon = 'edit',
}: Pick<ComponentProps<typeof EmptyState>, 'icon'>) {
  return <EmptyState icon={icon} title="No drafts" description="Write a note to start a draft." />;
}
