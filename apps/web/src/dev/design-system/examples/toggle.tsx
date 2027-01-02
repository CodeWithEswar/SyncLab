import { type ComponentProps, useState } from 'react';

import { Toggle, ToggleGroup } from '@synclab/ui';
export default function Example({
  disabled = false,
}: Pick<ComponentProps<typeof Toggle>, 'disabled'>) {
  const [pressed, setPressed] = useState(false);
  return (
    <ToggleGroup label="View">
      <Toggle disabled={disabled} pressed={pressed} onPressedChange={setPressed}>
        Compact
      </Toggle>
    </ToggleGroup>
  );
}
