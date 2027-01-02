import {
  Stack,
  TechnicalLabel,
  DeviceIdentifier,
  OperationIdentifier,
  VersionLabel,
} from '@synclab/ui';
export default function Example() {
  return (
    <Stack>
      <TechnicalLabel>Example identifiers</TechnicalLabel>
      <DeviceIdentifier id="device-0102030405" />
      <OperationIdentifier id="operation-0102030405" />
      <VersionLabel version="1" />
    </Stack>
  );
}
