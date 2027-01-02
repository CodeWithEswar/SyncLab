import type { IsometricDeviceSvgProps } from './IsometricDeviceSvg';
export const DEVICE_COLORS: Readonly<
  Record<NonNullable<IsometricDeviceSvgProps['accent']>, string>
> = {
  neutral: 'var(--foreground-muted)',
  blue: 'var(--information-foreground)',
  emerald: 'var(--success-foreground)',
  amber: 'var(--warning-foreground)',
  rose: 'var(--danger-foreground)',
};
