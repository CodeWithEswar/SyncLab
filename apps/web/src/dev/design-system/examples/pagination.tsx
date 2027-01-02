import { useState } from 'react';

import { Pagination } from '@synclab/ui';
export default function Example() {
  const [page, setPage] = useState(1);
  return <Pagination page={page} totalPages={5} onPageChange={setPage} />;
}
