import { type ComponentProps, useState } from 'react';
import { ExecutionTerminalPanel } from '../../../features/playground/ExecutionTerminalPanel';

import { Stack } from '@synclab/ui';
export default function Example({
  running = false,
}: Pick<ComponentProps<typeof ExecutionTerminalPanel>, 'running'>) {
  const [target, setTarget] = useState('service:api');
  const [paused, setPaused] = useState(false);
  const [last, setLast] = useState('No commands selected');
  return (
    <Stack>
      <ExecutionTerminalPanel
        devices={[]}
        selectedTargetId={target}
        onSelectedTargetChange={setTarget}
        events={[]}
        traffic={[]}
        droppedCount={0}
        consolePaused={paused}
        onTogglePause={() => setPaused(!paused)}
        onClearTerminal={() => setLast('Terminal cleared')}
        onClearTraffic={() => setLast('Traffic cleared')}
        running={running}
        onExecute={(op) => {
          setLast('Selected ' + op + ' locally');
          return Promise.resolve();
        }}
      />
      <output>{last}</output>
    </Stack>
  );
}
