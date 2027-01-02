import { CodeWorkspace } from '@synclab/ui';
export default function Example() {
  return (
    <CodeWorkspace
      files={[
        { path: 'draft.ts', code: 'export const draft = true' },
        { path: 'notes.json', code: '[]' },
      ]}
    />
  );
}
