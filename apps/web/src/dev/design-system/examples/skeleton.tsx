import { Skeleton } from '@synclab/ui';
export default function Example() {
  return (
    <div aria-busy="true" aria-label="Loading details" className="grid gap-3">
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-full" />
    </div>
  );
}
