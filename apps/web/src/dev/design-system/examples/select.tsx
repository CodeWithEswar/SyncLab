import { type ComponentProps } from 'react';

import { Select } from '@synclab/ui';
export default function Example({
  disabled = false,
  invalid = false,
}: Pick<ComponentProps<typeof Select>, 'disabled'> &
  Pick<ComponentProps<typeof Select>, 'invalid'>) {
  return (
    <Select
      aria-label="Order"
      defaultValue="latest"
      disabled={disabled}
      invalid={invalid}
      options={[
        { value: 'latest', label: 'Newest first' },
        { value: 'oldest', label: 'Oldest first' },
      ]}
    />
  );
}
