import { type ComponentProps } from 'react';

import { DatePicker } from '@synclab/ui';
export default function Example({
  disabled = false,
  invalid = false,
}: Pick<ComponentProps<typeof DatePicker>, 'disabled'> &
  Pick<ComponentProps<typeof DatePicker>, 'invalid'>) {
  return (
    <DatePicker
      aria-label="Review date"
      defaultValue="2026-06-15"
      disabled={disabled}
      invalid={invalid}
    />
  );
}
