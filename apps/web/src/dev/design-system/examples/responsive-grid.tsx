import { ResponsiveGrid, Surface } from '@synclab/ui';
export default function Example() {
  return (
    <ResponsiveGrid minItemWidth="10rem">
      {['Alpha', 'Beta', 'Gamma'].map((name) => (
        <Surface key={name} className="p-4">
          {name}
        </Surface>
      ))}
    </ResponsiveGrid>
  );
}
