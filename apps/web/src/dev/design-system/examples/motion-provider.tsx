import { MotionProvider, Text } from '@synclab/ui';
export default function Example() {
  return (
    <MotionProvider reducedMotion="user">
      <Text>Motion follows the system.</Text>
    </MotionProvider>
  );
}
