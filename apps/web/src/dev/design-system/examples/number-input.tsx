import { type ComponentProps } from 'react';

import { NumberInput, FormField, FieldLabel, FieldError } from '@synclab/ui';
export default function Example({
  disabled = false,
  invalid = false,
  readOnly = false,
}: Pick<ComponentProps<typeof NumberInput>, 'disabled'> &
  Pick<ComponentProps<typeof NumberInput>, 'invalid'> &
  Pick<ComponentProps<typeof NumberInput>, 'readOnly'>) {
  return (
    <FormField>
      <FieldLabel htmlFor="sample">Attempts</FieldLabel>
      <NumberInput
        id="sample"
        min={0}
        defaultValue={3}
        disabled={disabled}
        readOnly={readOnly}
        invalid={invalid}
        aria-describedby={invalid ? 'problem' : undefined}
      />
      {invalid && <FieldError id="problem">Check this value before continuing.</FieldError>}
    </FormField>
  );
}
