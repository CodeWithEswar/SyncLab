import { type ComponentProps } from 'react';

import { InputOTP, FormField, FieldLabel, FieldError } from '@synclab/ui';
export default function Example({
  disabled = false,
  invalid = false,
  readOnly = false,
}: Pick<ComponentProps<typeof InputOTP>, 'disabled'> &
  Pick<ComponentProps<typeof InputOTP>, 'invalid'> &
  Pick<ComponentProps<typeof InputOTP>, 'readOnly'>) {
  return (
    <FormField>
      <FieldLabel htmlFor="sample">Example code</FieldLabel>
      <InputOTP
        id="sample"
        defaultValue="012345"
        disabled={disabled}
        readOnly={readOnly}
        invalid={invalid}
        aria-describedby={invalid ? 'problem' : undefined}
      />
      {invalid && <FieldError id="problem">Check this value before continuing.</FieldError>}
    </FormField>
  );
}
