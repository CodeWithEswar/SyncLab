import { SyncPipelineStrip } from '../../../features/sync-studio/SyncPipelineStrip';

export default function Example() {
  return (
    <SyncPipelineStrip
      stages={[
        { id: 'draft', label: 'Draft', detail: 'Stored locally', icon: 'device', tone: 'success' },
        { id: 'send', label: 'Push', detail: 'Awaiting receipt', icon: 'clock', tone: 'warning' },
      ]}
    />
  );
}
