import { useState } from 'react';
import { OperationCard } from '../../../features/operation-studio/OperationCard';

import { Stack } from '@synclab/ui';
export default function Example() {
  const [id, setId] = useState('Select a record');
  return (
    <Stack>
      <OperationCard
        deviceName="Phone"
        operation={{
          operationId: 'demo-operation',
          collectionId: 'demo',
          collectionName: 'Notes',
          collectionSlug: 'notes',
          recordId: 'draft',
          deviceId: 'phone',
          operationType: 'update',
          baseRevision: 3,
          resultRevision: 4,
          protocolVersion: 1,
          status: 'applied',
          payloadHash: 'example',
          receivedAt: '2026-01-01T00:00:00Z',
          processedAt: '2026-01-01T00:00:01Z',
          errorCode: null,
        }}
        onSelect={(op) => setId(op.operationId)}
      />
      <output>{id}</output>
    </Stack>
  );
}
