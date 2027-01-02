import { ScrollArea, Stack } from '@synclab/ui';
export default function Example() {
  return (
    <ScrollArea className="h-28">
      <Stack>
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i}>Revision {i + 1}</span>
        ))}
      </Stack>
    </ScrollArea>
  );
}
