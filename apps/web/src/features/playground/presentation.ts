import { z } from 'zod';
import { useState, useEffect } from 'react';
import type { TopologyNode } from '@synclab/core';

const coordinate = z.number().finite().min(-100000).max(100000);
const point = z.object({ x: coordinate, y: coordinate });
const preferences = z.object({
  version: z.literal(1),
  layout: z.object({
    mode: z.enum(['manual', 'layered-horizontal', 'layered-vertical', 'radial']),
    positions: z.array(point.extend({ id: z.string().min(1).max(160) })).max(200),
    vertical: z.boolean(),
  }),
  viewport: point
    .extend({
      width: z.number().positive(),
      height: z.number().positive(),
      zoom: z.number().min(0.05).max(2),
    })
    .nullable(),
  grid: z.boolean(),
  snap: z.boolean(),
  minimap: z.boolean(),
  locked: z.boolean(),
  labels: z.boolean(),
  status: z.boolean(),
  hidden: z
    .array(
      z.enum([
        'virtual-device',
        'transport-boundary',
        'synchronization-api',
        'authoritative-database',
        'realtime-service',
      ]),
    )
    .max(5),
});
export type Preferences = z.infer<typeof preferences>;
export type Layout = Preferences['layout'];
export const kinds: Record<TopologyNode['kind'], string> = {
  'virtual-device': 'Device',
  'transport-boundary': 'Transport',
  'synchronization-api': 'Sync API',
  'authoritative-database': 'Database',
  'realtime-service': 'Wake-up',
};
export function readPresentation(key: string, vertical: boolean) {
  const defaults: Preferences = {
    version: 1,
    layout: { mode: vertical ? 'layered-vertical' : 'layered-horizontal', positions: [], vertical },
    viewport: null,
    grid: true,
    snap: false,
    minimap: true,
    locked: false,
    labels: true,
    status: true,
    hidden: [],
  };
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { prefs: defaults, error: false };
    if (raw.length > 64000) throw new Error('Layout too large');
    const prefs = preferences.parse(JSON.parse(raw));
    if (new Set(prefs.layout.positions.map((p) => p.id)).size !== prefs.layout.positions.length)
      throw new Error('Duplicate node');
    return { prefs, error: false };
  } catch {
    return { prefs: defaults, error: true };
  }
}
export function usePresentation(key: string) {
  const [initial] = useState(() => readPresentation(key, window.innerWidth < 900));
  const [prefs, set] = useState(initial.prefs);
  const [failed, setFailed] = useState(initial.error);
  useEffect(() => {
    if (prefs === initial.prefs) return;
    try {
      localStorage.setItem(key, JSON.stringify(preferences.parse(prefs)));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [key, prefs, initial]);
  return { prefs, set, failed };
}
