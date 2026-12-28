export const TYPOGRAPHY_SCALE = {
  display: { size: 'clamp(2.25rem, 4vw, 3rem)', lineHeight: 1.08, tracking: '-0.03em' },
  pageTitle: { size: 'clamp(1.625rem, 2.4vw, 2rem)', lineHeight: 1.15, tracking: '-0.025em' },
  sectionTitle: { size: 'clamp(1.125rem, 1.5vw, 1.375rem)', lineHeight: 1.25, tracking: '-0.02em' },
  cardTitle: { size: '0.9375rem', lineHeight: 1.35, tracking: '-0.01em' },
  body: { size: '0.875rem', lineHeight: 1.55, tracking: '0' },
  label: { size: '0.8125rem', lineHeight: 1.4, tracking: '0' },
  technical: { size: '0.75rem', lineHeight: 1.45, tracking: '0' },
  caption: { size: '0.75rem', lineHeight: 1.4, tracking: '0.01em' },
} as const;
