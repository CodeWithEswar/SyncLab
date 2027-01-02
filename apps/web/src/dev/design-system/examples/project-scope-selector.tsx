import { type ComponentProps, useState } from 'react';
import { ProjectScopeSelector } from '../../../features/operation-studio/ProjectScopeSelector';

export default function Example({
  loading = false,
}: Pick<ComponentProps<typeof ProjectScopeSelector>, 'loading'>) {
  const [, select] = useState<unknown>(null);
  return (
    <ProjectScopeSelector
      workspaces={[]}
      projects={[]}
      selectedWorkspace={null}
      selectedProject={null}
      loading={loading}
      onSelectProject={(_, p) => select(p)}
      onSelectWorkspace={select}
    />
  );
}
