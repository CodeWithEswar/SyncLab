import { BarChart } from '@synclab/ui';
export default function Example() {
  return (
    <BarChart
      label="Illustrative delay"
      series={[
        { name: 'Phone', value: 24 },
        { name: 'Tablet', value: 16 },
      ]}
      unit=" ms"
    />
  );
}
