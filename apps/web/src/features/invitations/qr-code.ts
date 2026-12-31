import QRCode from 'qrcode';

export const QR_QUIET_ZONE_MODULES = 4;
export const QR_FOREGROUND = '#09090b';
export const QR_BACKGROUND = '#ffffff';
export const QR_LOGO_FRAME = '#3f3f46';
export const QR_LOGO_INK = '#fafafa';

export interface BrandedQrLogoBox {
  readonly start: number;
  readonly size: number;
}

export interface BrandedQrMatrix {
  readonly moduleCount: number;
  readonly quietZone: number;
  readonly totalModules: number;
  readonly isDark: (row: number, col: number) => boolean;
  readonly logoBox: BrandedQrLogoBox | null;
}

function isInFinderPattern(row: number, col: number, count: number): boolean {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= count - 7;
  const inBottomLeft = row >= count - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

function computeLogoBox(moduleCount: number, includeLogo: boolean): BrandedQrLogoBox | null {
  if (!includeLogo || moduleCount < 25) return null;
  // Target ~18% of QR symbol width (well inside Error Correction H's 30% recovery budget).
  // Keep size odd so the logo centers symmetrically on the module grid and never touches finders/timing.
  let logoModules = Math.floor(moduleCount * 0.18);
  if (logoModules % 2 === 0) logoModules -= 1;
  logoModules = Math.max(5, Math.min(9, logoModules));
  const start = Math.floor((moduleCount - logoModules) / 2);
  return { start, size: logoModules };
}

function isInLogoClearance(row: number, col: number, box: BrandedQrLogoBox | null): boolean {
  if (!box) return false;
  return (
    row >= box.start && row < box.start + box.size && col >= box.start && col < box.start + box.size
  );
}

/**
 * Generates an ISO/IEC 18004 standards-compliant QR matrix at Error Correction Level H
 * completely locally in memory (invitation URLs never leave the client).
 */
export function buildBrandedQrMatrix(value: string, includeLogo = true): BrandedQrMatrix {
  const qr = QRCode.create(value, { errorCorrectionLevel: 'H' });
  const moduleCount = qr.modules.size;
  const quietZone = QR_QUIET_ZONE_MODULES;
  const totalModules = moduleCount + quietZone * 2;
  const logoBox = computeLogoBox(moduleCount, includeLogo);

  return {
    moduleCount,
    quietZone,
    totalModules,
    logoBox,
    isDark: (row: number, col: number) => {
      if (row < 0 || col < 0 || row >= moduleCount || col >= moduleCount) return false;
      if (isInLogoClearance(row, col, logoBox)) return false;
      return Boolean(qr.modules.get(row, col));
    },
  };
}

function finderPatternSvg(x: number, y: number): string {
  return [
    `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.6" fill="none" stroke="${QR_FOREGROUND}" stroke-width="1"/>`,
    `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="0.85" fill="${QR_FOREGROUND}"/>`,
  ].join('');
}

function syncLabCenterLogoSvg(box: BrandedQrLogoBox, quietZone: number): string {
  const pad = 0.45;
  const tileX = quietZone + box.start + pad;
  const tileY = quietZone + box.start + pad;
  const tileSize = box.size - pad * 2;
  const scale = tileSize / 32;

  // Embedded official SyncLab mark from `apps/web/public/icon.svg` (zero external URLs).
  return [
    `<rect x="${quietZone + box.start}" y="${quietZone + box.start}" width="${box.size}" height="${box.size}" rx="${(box.size * 0.24).toFixed(2)}" fill="${QR_BACKGROUND}"/>`,
    `<g transform="translate(${tileX.toFixed(3)} ${tileY.toFixed(3)}) scale(${scale.toFixed(4)})">`,
    `<rect width="32" height="32" rx="7" fill="${QR_FOREGROUND}"/>`,
    `<rect x="2" y="2" width="28" height="28" rx="6" fill="none" stroke="${QR_LOGO_FRAME}" stroke-width="1.25"/>`,
    `<path d="M16 9.5V16M16 16L10.4 20.6M16 16L21.6 20.6" stroke="${QR_LOGO_INK}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<circle cx="16" cy="9" r="2.25" fill="${QR_LOGO_INK}"/>`,
    `<circle cx="10" cy="21" r="2.25" fill="${QR_LOGO_INK}"/>`,
    `<circle cx="22" cy="21" r="2.25" fill="${QR_LOGO_INK}"/>`,
    `<circle cx="16" cy="16" r="2" fill="${QR_LOGO_INK}"/>`,
    `</g>`,
  ].join('');
}

function roundedRectSubpath(x: number, y: number, size: number, r: number): string {
  const x2 = x + size;
  const y2 = y + size;
  return `M${(x + r).toFixed(2)},${y.toFixed(2)}H${(x2 - r).toFixed(2)}A${r},${r},0,0,1,${x2.toFixed(2)},${(y + r).toFixed(2)}V${(y2 - r).toFixed(2)}A${r},${r},0,0,1,${(x2 - r).toFixed(2)},${y2.toFixed(2)}H${(x + r).toFixed(2)}A${r},${r},0,0,1,${x.toFixed(2)},${(y2 - r).toFixed(2)}V${(y + r).toFixed(2)}A${r},${r},0,0,1,${(x + r).toFixed(2)},${y.toFixed(2)}Z`;
}

/**
 * Combines all rounded QR data modules into a single compact SVG path string,
 * cutting DOM nodes from ~800+ `<rect>` elements down to 1 `<path>`.
 */
export function buildBrandedQrDataPath(matrix: BrandedQrMatrix): string {
  const { moduleCount, quietZone, logoBox } = matrix;
  const parts: string[] = [];
  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (isInFinderPattern(row, col, moduleCount)) continue;
      if (isInLogoClearance(row, col, logoBox)) continue;
      if (!matrix.isDark(row, col)) continue;
      parts.push(roundedRectSubpath(col + quietZone + 0.06, row + quietZone + 0.06, 0.88, 0.28));
    }
  }
  return parts.join('');
}

/**
 * Generates a self-contained branded SVG QR code with rounded data modules,
 * smooth finder patterns, 4-module quiet zone, solid white backing, and the
 * embedded official SyncLab mark in the center.
 */
export function buildBrandedQrSvg(
  value: string,
  options: { readonly size?: number; readonly includeLogo?: boolean } = {},
): string {
  const { size = 256, includeLogo = true } = options;
  const matrix = buildBrandedQrMatrix(value, includeLogo);
  const { moduleCount, quietZone, totalModules, logoBox } = matrix;
  const dataPath = buildBrandedQrDataPath(matrix);

  const finders = [
    finderPatternSvg(quietZone, quietZone),
    finderPatternSvg(quietZone + moduleCount - 7, quietZone),
    finderPatternSvg(quietZone, quietZone + moduleCount - 7),
  ].join('');

  const logo = logoBox ? syncLabCenterLogoSvg(logoBox, quietZone) : '';

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${totalModules} ${totalModules}" role="img" aria-label="Workspace invitation QR code" shape-rendering="geometricPrecision">`,
    `<rect width="${totalModules}" height="${totalModules}" fill="${QR_BACKGROUND}"/>`,
    `<path d="${dataPath}" fill="${QR_FOREGROUND}"/>`,
    finders,
    logo,
    `</svg>`,
  ].join('');
}

/**
 * Rasterizes the branded SVG QR code to an RGBA pixel buffer for automated
 * scanning tests (without requiring native canvas libraries).
 */
export function rasterizeBrandedQrToRgba(
  value: string,
  options: { readonly scale?: number; readonly includeLogo?: boolean } = {},
): { readonly data: Uint8ClampedArray; readonly width: number; readonly height: number } {
  const { scale = 8, includeLogo = true } = options;
  const matrix = buildBrandedQrMatrix(value, includeLogo);
  const width = matrix.totalModules * scale;
  const height = matrix.totalModules * scale;
  const data = new Uint8ClampedArray(width * height * 4);
  data.fill(255); // solid white background + full alpha

  for (let row = 0; row < matrix.moduleCount; row += 1) {
    for (let col = 0; col < matrix.moduleCount; col += 1) {
      if (!matrix.isDark(row, col)) continue;
      const startX = (col + matrix.quietZone) * scale;
      const startY = (row + matrix.quietZone) * scale;
      const pad = isInFinderPattern(row, col, matrix.moduleCount) ? 0 : Math.floor(scale * 0.06);
      for (let py = startY + pad; py < startY + scale - pad; py += 1) {
        for (let px = startX + pad; px < startX + scale - pad; px += 1) {
          const idx = (py * width + px) * 4;
          data[idx] = 9;
          data[idx + 1] = 9;
          data[idx + 2] = 11;
          data[idx + 3] = 255;
        }
      }
    }
  }

  // Paint the center logo tile solid dark so the decoder genuinely verifies logo occlusion recovery.
  if (matrix.logoBox) {
    const startX = (matrix.logoBox.start + matrix.quietZone) * scale + Math.round(scale * 0.45);
    const startY = (matrix.logoBox.start + matrix.quietZone) * scale + Math.round(scale * 0.45);
    const tilePx = matrix.logoBox.size * scale - Math.round(scale * 0.9);
    for (let py = startY; py < startY + tilePx; py += 1) {
      for (let px = startX; px < startX + tilePx; px += 1) {
        if (px < 0 || py < 0 || px >= width || py >= height) continue;
        const idx = (py * width + px) * 4;
        data[idx] = 9;
        data[idx + 1] = 9;
        data[idx + 2] = 11;
        data[idx + 3] = 255;
      }
    }
  }

  return { data, width, height };
}

export async function renderBrandedQrPngBlob(
  value: string,
  exportSize = 1024,
  includeLogo = true,
): Promise<Blob> {
  const svg = buildBrandedQrSvg(value, { size: exportSize, includeLogo });
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Unable to render QR image.'));
      element.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = exportSize;
    canvas.height = exportSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');
    ctx.fillStyle = QR_BACKGROUND;
    ctx.fillRect(0, 0, exportSize, exportSize);
    ctx.drawImage(img, 0, 0, exportSize, exportSize);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Unable to encode PNG image.'));
      }, 'image/png');
    });
    return pngBlob;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function downloadBrandedQrSvg(
  value: string,
  filename = 'synclab-workspace-invitation.svg',
  size = 1024,
): void {
  const svg = buildBrandedQrSvg(value, { size, includeLogo: true });
  triggerBlobDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), filename);
}

export async function downloadBrandedQrPng(
  value: string,
  filename = 'synclab-workspace-invitation.png',
  exportSize = 1024,
): Promise<void> {
  const blob = await renderBrandedQrPngBlob(value, exportSize, true);
  triggerBlobDownload(blob, filename);
}

export function isLocalOriginUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1' ||
      parsed.hostname.endsWith('.local')
    );
  } catch {
    return false;
  }
}
