import { type ComponentProps, useState } from 'react';

import { SearchInput, FormField, FieldLabel, FieldError } from '@synclab/ui';
export default function Example({
  disabled = false,
  invalid = false,
  readOnly = false,
}: Pick<ComponentProps<typeof SearchInput>, 'disabled'> &
  Pick<ComponentProps<typeof SearchInput>, 'invalid'> &
  Pick<ComponentProps<typeof SearchInput>, 'readOnly'>) {
  const [query, setQuery] = useState('Phone');
  return (
    <FormField>
      <FieldLabel htmlFor="sample">Filter devices</FieldLabel>
      <SearchInput
        id="sample"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onClear={() => setQuery('')}
        disabled={disabled}
        readOnly={readOnly}
        invalid={invalid}
        aria-describedby={invalid ? 'problem' : undefined}
      />
      {invalid && <FieldError id="problem">Check this value before continuing.</FieldError>}
    </FormField>
  );
}
