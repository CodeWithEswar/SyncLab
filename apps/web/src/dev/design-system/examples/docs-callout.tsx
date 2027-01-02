import { type ComponentProps } from 'react';
import { DocsCallout } from '../../../features/docs/mdx/DocsCallout';

export default function Example({
  type = 'tip',
}: Pick<ComponentProps<typeof DocsCallout>, 'type'>) {
  return (
    <DocsCallout type={type}>Keep pending edits until the server confirms the outcome.</DocsCallout>
  );
}
