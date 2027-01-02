export function rgba(value: string) {
  if (/^#[0-9a-f]{6}$/i.test(value))
    return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
  if (/^rgba?\(/.test(value)) return value.match(/[\d.]+/g)?.map(Number) ?? [];
  return [];
}
export function contrast(fg: string, bg: string, canvas: string) {
  const over = (a: number[], b: number[]) =>
    a.slice(0, 3).map((c, i) => c * (a[3] ?? 1) + (b[i] ?? 0) * (1 - (a[3] ?? 1)));
  const lum = (channels: number[]) =>
    channels.reduce((sum, c, i) => {
      const n = c / 255;
      return (
        sum +
        ([0.2126, 0.7152, 0.0722][i] ?? 0) *
          (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
      );
    }, 0);
  const base = over(rgba(bg), rgba(canvas));
  const ink = over(rgba(fg), base);
  if (base.length !== 3 || ink.length !== 3) return null;
  const a = lum(base),
    b = lum(ink);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
