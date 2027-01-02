import { type ComponentProps } from 'react';

import { Container } from '@synclab/ui';
export default function Example({ size = 'md' }: Pick<ComponentProps<typeof Container>, 'size'>) {
  return (
    <Container
      size={size}
      className="rounded-[var(--radius-panel)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-elevated)]/40 py-6 text-center text-xs text-[var(--foreground-muted)]"
    >
      Record details ({size})
    </Container>
  );
}
