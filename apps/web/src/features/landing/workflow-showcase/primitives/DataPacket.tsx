export interface DataPacketProps {
  readonly path: string;
  readonly color?: string;
  readonly radius?: number;
  readonly durationSec?: number;
  readonly delaySec?: number;
  readonly playing?: boolean;
  readonly reducedMotion?: boolean;
}

/**
 * Small glowing operation packet traveling smoothly along an SVG path via SMIL animateMotion.
 * Frozen automatically when `reducedMotion` or `!playing`.
 */
export function DataPacket({
  path,
  color = '#60a5fa',
  radius = 3.2,
  durationSec = 2.4,
  delaySec = 0,
  playing = true,
  reducedMotion = false,
}: DataPacketProps) {
  if (reducedMotion || !playing) return null;

  return (
    <circle r={radius} fill={color} opacity="0.95" visibility="hidden">
      <set attributeName="visibility" to="visible" begin={`${delaySec}s`} />
      <animateMotion
        path={path}
        dur={`${durationSec}s`}
        begin={`${delaySec}s`}
        repeatCount="indefinite"
      />
    </circle>
  );
}
