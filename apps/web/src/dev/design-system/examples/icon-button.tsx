import { type ComponentProps, useState } from 'react';

import { IconButton, Icon } from '@synclab/ui';
export default function Example({
  size = 'sm',
  disabled = false,
  loading = false,
}: Pick<ComponentProps<typeof IconButton>, 'size'> &
  Pick<ComponentProps<typeof IconButton>, 'disabled'> &
  Pick<ComponentProps<typeof IconButton>, 'loading'>) {
  const [saved, setSaved] = useState(false);
  return (
    <IconButton
      aria-label="Toggle bookmark"
      aria-pressed={saved}
      size={size}
      disabled={disabled}
      loading={loading}
      icon={<Icon name={saved ? 'check' : 'bookmark'} />}
      onClick={() => setSaved(!saved)}
    />
  );
}
