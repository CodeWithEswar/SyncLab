import { useState } from 'react';

import { NavigationMenu, NavigationItem } from '@synclab/ui';
export default function Example() {
  const [active, setActive] = useState('Details');
  return (
    <NavigationMenu label="Example views">
      {['Details', 'History'].map((label) => (
        <NavigationItem
          key={label}
          active={label === active}
          aria-current={label === active ? 'page' : undefined}
          onClick={() => setActive(label)}
        >
          {label}
        </NavigationItem>
      ))}
    </NavigationMenu>
  );
}
