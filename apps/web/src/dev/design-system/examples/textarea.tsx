import { type ComponentProps } from 'react';

import { Textarea, FormField, FieldLabel, FieldError } from '@synclab/ui';
export default function Example({
  disabled = false,
  invalid = false,
  readOnly = false,
}: Pick<ComponentProps<typeof Textarea>, 'disabled'> &
  Pick<ComponentProps<typeof Textarea>, 'invalid'> &
  Pick<ComponentProps<typeof Textarea>, 'readOnly'>) {
  return (
    <FormField>
      <FieldLabel htmlFor="sample">Note</FieldLabel>
      <Textarea
        id="sample"
        rows={3}
        defaultValue="Review offline edits"
        disabled={disabled}
        readOnly={readOnly}
        invalid={invalid}
        aria-describedby={invalid ? 'problem' : undefined}
      />
      {invalid && <FieldError id="problem">Check this value before continuing.</FieldError>}
    </FormField>
  );
}
