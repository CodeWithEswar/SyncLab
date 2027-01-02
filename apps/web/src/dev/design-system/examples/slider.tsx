import { type ComponentProps, useState } from 'react';

import { Slider } from '@synclab/ui';
export default function Example({
  disabled = false,
}: Pick<ComponentProps<typeof Slider>, 'disabled'>) {
  const [values, setValues] = useState([25]);
  return (
    <>
      <Slider
        aria-label="Delay"
        value={values}
        onValueChange={setValues}
        disabled={disabled}
        step={5}
      />
      <output>{values[0]} ms</output>
    </>
  );
}
