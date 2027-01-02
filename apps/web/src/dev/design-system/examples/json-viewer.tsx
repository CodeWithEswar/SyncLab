import { JsonViewer } from '@synclab/ui';
export default function Example() {
  return <JsonViewer value={{ device: 'Phone', revisions: [1, 2, 3] }} />;
}
