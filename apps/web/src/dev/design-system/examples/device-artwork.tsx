import { type ComponentProps } from 'react';
import { DeviceArtwork } from '../../../features/devices/DeviceArtwork';

import { Stack, Text } from '@synclab/ui';
export default function Example({
  profile = 'mobile',
}: Pick<ComponentProps<typeof DeviceArtwork>, 'profile'>) {
  return (
    <Stack>
      <DeviceArtwork profile={profile} />
      <Text>{profile}</Text>
    </Stack>
  );
}
