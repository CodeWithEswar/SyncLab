import { type ComponentProps } from 'react';
import { NotificationEmptyState } from '../../../features/notifications/NotificationEmptyState';

export default function Example({
  variant = 'unread',
  compact = true,
}: Pick<ComponentProps<typeof NotificationEmptyState>, 'variant'> &
  Pick<ComponentProps<typeof NotificationEmptyState>, 'compact'>) {
  return <NotificationEmptyState variant={variant} compact={compact} />;
}
