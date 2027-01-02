import { type ComponentProps, useState } from 'react';

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  Button,
} from '@synclab/ui';
export default function Example({
  variant = 'default',
}: Pick<ComponentProps<typeof Card>, 'variant'>) {
  const [open, setOpen] = useState(false);
  return (
    <Card variant={variant}>
      <CardHeader>
        <CardTitle>Field notes</CardTitle>
        <CardDescription>Local collection</CardDescription>
      </CardHeader>
      <CardContent>{open ? 'Two draft records' : 'Details hidden'}</CardContent>
      <CardFooter>
        <Button size="sm" variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
          Toggle details
        </Button>
      </CardFooter>
    </Card>
  );
}
