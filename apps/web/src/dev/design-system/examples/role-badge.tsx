import { type ComponentProps } from 'react';
import { RoleBadge } from '../../../features/permissions/PermissionGate';

export default function Example({
  role = 'editor',
}: Pick<ComponentProps<typeof RoleBadge>, 'role'>) {
  return <RoleBadge role={role} />;
}
