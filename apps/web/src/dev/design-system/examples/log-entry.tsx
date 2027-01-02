import { type ComponentProps } from 'react';

import { LogEntry } from '@synclab/ui';
export default function Example({
  level = 'INFO',
}: Pick<ComponentProps<typeof LogEntry>, 'level'>) {
  return <LogEntry timestamp="2026-01-01T12:00:00Z" level={level} message="Preview opened" />;
}
