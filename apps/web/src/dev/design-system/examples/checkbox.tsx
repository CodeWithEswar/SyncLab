import { type ComponentProps } from 'react';

import { Checkbox, FieldLabel } from '@synclab/ui';
export default function Example({
  disabled = false,
}: Pick<ComponentProps<typeof Checkbox>, 'disabled'>) {
  return (
    <div className="flex items-center gap-2">
      <Checkbox id="include" disabled={disabled} defaultChecked />
      <FieldLabel htmlFor="include">Show archived records</FieldLabel>
    </div>
  );
}
