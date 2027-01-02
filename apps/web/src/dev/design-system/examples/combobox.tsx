import { type ComponentProps } from 'react';

import { Combobox, FormField, FieldLabel, FieldError } from '@synclab/ui';
export default function Example({
  disabled = false,
  invalid = false,
  readOnly = false,
}: Pick<ComponentProps<typeof Combobox>, 'disabled'> &
  Pick<ComponentProps<typeof Combobox>, 'invalid'> &
  Pick<ComponentProps<typeof Combobox>, 'readOnly'>) {
  return (
    <FormField>
      <FieldLabel htmlFor="sample">Platform</FieldLabel>
      <Combobox
        id="sample"
        suggestions={['Android', 'iOS', 'Web']}
        disabled={disabled}
        readOnly={readOnly}
        invalid={invalid}
        aria-describedby={invalid ? 'problem' : undefined}
      />
      {invalid && <FieldError id="problem">Check this value before continuing.</FieldError>}
    </FormField>
  );
}
