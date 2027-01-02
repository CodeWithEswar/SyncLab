import { useState } from 'react';

import {
  Form,
  FormField,
  FieldLabel,
  Input,
  FieldError,
  FieldDescription,
  Button,
} from '@synclab/ui';
export default function Example() {
  const [name, setName] = useState('');
  const [error, setError] = useState(false);
  return (
    <Form
      onSubmit={(e) => {
        e.preventDefault();
        setError(!name.trim());
      }}
    >
      <FormField>
        <FieldLabel htmlFor="draft" required>
          Draft name
        </FieldLabel>
        <Input
          id="draft"
          value={name}
          onChange={(e) => setName(e.target.value)}
          invalid={error}
          aria-describedby="hint"
        />
        {error ? (
          <FieldError id="hint">Enter a draft name.</FieldError>
        ) : (
          <FieldDescription id="hint">Visible only here.</FieldDescription>
        )}
      </FormField>
      <Button type="submit">Validate</Button>
    </Form>
  );
}
