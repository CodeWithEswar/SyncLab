import { type ComponentProps, useState } from 'react';

import { Button, Form, Icon } from '@synclab/ui';
export default function Example({
  variant = 'primary',
  size = 'default',
  disabled = false,
  loading = false,
  leadingIcon = false,
}: Pick<ComponentProps<typeof Button>, 'variant'> &
  Pick<ComponentProps<typeof Button>, 'size'> &
  Pick<ComponentProps<typeof Button>, 'disabled'> &
  Pick<ComponentProps<typeof Button>, 'loading'> & { leadingIcon: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <Form
      onSubmit={(e) => {
        e.preventDefault();
        setDone(true);
      }}
    >
      <Button
        type="submit"
        variant={variant}
        size={size}
        disabled={disabled}
        loading={loading}
        loadingText="Saving…"
        leadingIcon={variant === 'icon' || leadingIcon ? <Icon name="check" /> : undefined}
        aria-label="Save draft"
      >
        {variant === 'icon' ? null : 'Save draft'}
      </Button>
      {done && <output> Draft saved in preview</output>}
    </Form>
  );
}
