import { useState } from 'react';
import { Canvas } from '../../../features/playground/Canvas';
import { ReactFlowProvider } from '@xyflow/react';
import type { Preferences } from '../../../features/playground/presentation';

export default function Example() {
  const [selection, select] = useState<string[]>([]);
  const [large, setLarge] = useState(false);
  const [prefs, set] = useState<Preferences>({
    version: 1,
    layout: { mode: 'manual', positions: [], vertical: false },
    viewport: null,
    grid: true,
    snap: false,
    minimap: true,
    locked: false,
    labels: true,
    status: true,
    hidden: [],
  });
  const base = {
    position: { x: 0, y: 0 },
    layer: 0,
    pinned: false,
    hidden: false,
    presentationVersion: 1,
    status: 'unknown',
    metadata: {},
  };
  return (
    <ReactFlowProvider>
      <div style={{ height: large ? 640 : 420 }}>
        <Canvas
          prefs={prefs}
          set={set}
          selection={selection}
          select={select}
          profiles={new Map()}
          fullscreen={large}
          expand={() => setLarge(!large)}
          graph={{
            workspaceId: 'demo',
            projectId: 'example',
            nodes: [
              { ...base, id: 'phone', kind: 'virtual-device', label: 'Phone', resourceId: 'phone' },
              {
                ...base,
                id: 'gate',
                kind: 'transport-boundary',
                label: 'Transport',
                resourceId: 'gate',
                layer: 1,
                position: { x: 300, y: 0 },
              },
            ],
            edges: [
              {
                id: 'link',
                sourceNodeId: 'phone',
                targetNodeId: 'gate',
                relationship: 'device-to-transport',
                state: 'enabled',
                label: 'Enabled',
              },
            ],
            hiddenNodeIds: [],
            missingResourceIds: [],
          }}
        />
      </div>
      <output>Phone to transport · {selection.join(', ') || 'No selection'}</output>
    </ReactFlowProvider>
  );
}
