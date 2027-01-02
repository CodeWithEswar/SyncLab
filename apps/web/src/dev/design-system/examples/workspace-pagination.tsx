import { type ComponentProps, useState } from 'react';
import { WorkspacePagination } from '../../../features/workspaces/WorkspacePagination';

export default function Example({
  showPageSize = true,
}: Pick<ComponentProps<typeof WorkspacePagination>, 'showPageSize'>) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  return (
    <WorkspacePagination
      page={page}
      totalItems={126}
      pageSize={size}
      onPageChange={setPage}
      onPageSizeChange={(v) => {
        setSize(v);
        setPage(1);
      }}
      showPageSize={showPageSize}
    />
  );
}
