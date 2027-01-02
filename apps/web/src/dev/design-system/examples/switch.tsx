import { type ComponentProps } from 'react';

import { Switch, FieldLabel } from '@synclab/ui';
export default function Example({
  disabled = false,
}: Pick<ComponentProps<typeof Switch>, 'disabled'>) {
  return (
    <div className="flex items-center gap-2">
      <Switch id="include" disabled={disabled} defaultChecked />
      <FieldLabel htmlFor="include">Show archived records</FieldLabel>
    </div>
  );
}
