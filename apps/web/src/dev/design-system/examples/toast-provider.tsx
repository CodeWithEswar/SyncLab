import { ToastProvider, Button, useToast } from '@synclab/ui';
export default function Example() {
  return (
    <ToastProvider>
      <ExampleToast />
    </ToastProvider>
  );
}
function ExampleToast() {
  const { notify } = useToast();
  return (
    <Button onClick={() => notify({ title: 'Preview checked', variant: 'success' })}>
      Show toast
    </Button>
  );
}
