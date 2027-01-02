import { type ComponentProps } from 'react';

import { DataTable } from '@synclab/ui';
export default function Example({
  loading = false,
  searchable = true,
  pageSize = 2,
}: Pick<ComponentProps<typeof DataTable>, 'loading'> &
  Pick<ComponentProps<typeof DataTable>, 'searchable'> &
  Pick<ComponentProps<typeof DataTable>, 'pageSize'>) {
  return (
    <DataTable
      caption="Example devices"
      rows={['Phone', 'Laptop', 'Tablet']}
      getKey={(row) => row}
      columns={[{ label: 'Device', value: (row) => row }]}
      loading={loading}
      searchable={searchable}
      pageSize={pageSize}
    />
  );
}
