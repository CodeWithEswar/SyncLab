import { type ComponentProps } from 'react';

import { Input, FormField, FieldLabel, InputGroup, FieldError } from '@synclab/ui';
export default function Example({
  disabled = false,
  invalid = false,
  readOnly = false,
}: Pick<ComponentProps<typeof Input>, 'disabled'> &
  Pick<ComponentProps<typeof Input>, 'invalid'> &
  Pick<ComponentProps<typeof Input>, 'readOnly'>) {
  return (
    <FormField>
      <FieldLabel htmlFor="sample">Name</FieldLabel>
      <InputGroup>
        <Input
          id="sample"
          defaultValue="Atlas"
          disabled={disabled}
          readOnly={readOnly}
          invalid={invalid}
          aria-describedby={invalid ? 'problem' : undefined}
        />
      </InputGroup>
      {invalid && <FieldError id="problem">Check this value before continuing.</FieldError>}
    </FormField>
  );
}
