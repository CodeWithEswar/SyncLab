import { ErrorDetails } from '@synclab/ui';
export default function Example() {
  return <ErrorDetails diagnostic={{ category: 'Preview', message: 'No example selected' }} />;
}
