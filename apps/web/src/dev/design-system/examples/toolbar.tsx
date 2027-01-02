import { useState } from 'react';

import { StickyToolbar, Toolbar, ToolbarGroup, SearchInput, Button } from '@synclab/ui';
export default function Example() {
  const [q, setQ] = useState('Atlas');
  return (
    <StickyToolbar>
      <Toolbar aria-label="Filter">
        <ToolbarGroup>
          <SearchInput aria-label="Filter" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button variant="ghost" onClick={() => setQ('')}>
            Clear
          </Button>
        </ToolbarGroup>
      </Toolbar>
    </StickyToolbar>
  );
}
