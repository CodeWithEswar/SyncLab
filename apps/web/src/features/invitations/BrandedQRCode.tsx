import { useMemo } from 'react';
import { cn } from '@synclab/ui';
import {
  QR_BACKGROUND,
  QR_FOREGROUND,
  QR_LOGO_FRAME,
  QR_LOGO_INK,
  buildBrandedQrDataPath,
  buildBrandedQrMatrix,
} from './qr-code';

export interface BrandedQRCodeProps {
  /** Authoritative URL or payload encoded locally into the QR code. */
  readonly value: string;
  /** Accessible label describing the QR code purpose. */
  readonly label?: string;
  /** Whether to embed the official SyncLab geometric mark at the center. */
  readonly includeLogo?: boolean;
  /** Optional className for outer frame styling. */
  readonly className?: string;
}

/**
 * Pure React JSX branded QR code renderer (zero `dangerouslySetInnerHTML`, zero network requests).
 * Uses a single combined `<path>` for all rounded data modules for minimal DOM overhead.
 * Always renders high-contrast dark modules on a solid white surface with a 4-module quiet zone
 * so scanning remains reliable across light, dark, and system themes.
 */
export function BrandedQRCode({
  value,
  label = 'SyncLab workspace invitation QR code',
  includeLogo = true,
  className,
}: BrandedQRCodeProps) {
  const { matrix, dataPath } = useMemo(() => {
    const built = buildBrandedQrMatrix(value, includeLogo);
    return { matrix: built, dataPath: buildBrandedQrDataPath(built) };
  }, [includeLogo, value]);

  const { moduleCount, quietZone, totalModules, logoBox } = matrix;
  const finderCoords = [
    { key: 'tl', x: quietZone, y: quietZone },
    { key: 'tr', x: quietZone + moduleCount - 7, y: quietZone },
    { key: 'bl', x: quietZone, y: quietZone + moduleCount - 7 },
  ];

  return (
    <div
      className={cn(
        'mx-auto flex aspect-square w-full max-w-[15rem] items-center justify-center rounded-[20px] border border-[var(--border)] bg-white p-2 shadow-sm sm:max-w-[16.5rem]',
        className,
      )}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${totalModules} ${totalModules}`}
        role="img"
        aria-label={label}
        shapeRendering="geometricPrecision"
        className="size-full"
      >
        <rect width={totalModules} height={totalModules} fill={QR_BACKGROUND} />
        <path d={dataPath} fill={QR_FOREGROUND} />
        {finderCoords.map((f) => (
          <g key={f.key}>
            <rect
              x={f.x + 0.5}
              y={f.y + 0.5}
              width={6}
              height={6}
              rx={1.6}
              fill="none"
              stroke={QR_FOREGROUND}
              strokeWidth={1}
            />
            <rect x={f.x + 2} y={f.y + 2} width={3} height={3} rx={0.85} fill={QR_FOREGROUND} />
          </g>
        ))}
        {logoBox ? (
          <g>
            <rect
              x={quietZone + logoBox.start}
              y={quietZone + logoBox.start}
              width={logoBox.size}
              height={logoBox.size}
              rx={logoBox.size * 0.24}
              fill={QR_BACKGROUND}
            />
            <g
              transform={`translate(${quietZone + logoBox.start + 0.45} ${quietZone + logoBox.start + 0.45}) scale(${(logoBox.size - 0.9) / 32})`}
            >
              <rect width={32} height={32} rx={7} fill={QR_FOREGROUND} />
              <rect
                x={2}
                y={2}
                width={28}
                height={28}
                rx={6}
                fill="none"
                stroke={QR_LOGO_FRAME}
                strokeWidth={1.25}
              />
              <path
                d="M16 9.5V16M16 16L10.4 20.6M16 16L21.6 20.6"
                stroke={QR_LOGO_INK}
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx={16} cy={9} r={2.25} fill={QR_LOGO_INK} />
              <circle cx={10} cy={21} r={2.25} fill={QR_LOGO_INK} />
              <circle cx={22} cy={21} r={2.25} fill={QR_LOGO_INK} />
              <circle cx={16} cy={16} r={2} fill={QR_LOGO_INK} />
            </g>
          </g>
        ) : null}
      </svg>
    </div>
  );
}
