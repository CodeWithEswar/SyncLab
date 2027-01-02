import { type ComponentProps } from 'react';

import { RadioGroup, RadioGroupItem } from '@synclab/ui';
export default function Example({
  disabled = false,
}: Pick<ComponentProps<typeof RadioGroup>, 'disabled'>) {
  return (
    <RadioGroup aria-label="Direction" defaultValue="Push" disabled={disabled}>
      {['Push', 'Pull'].map((value) => (
        <label key={value} className="flex gap-2">
          <RadioGroupItem value={value} />
          {value}
        </label>
      ))}
    </RadioGroup>
  );
}
