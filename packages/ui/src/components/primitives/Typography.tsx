import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../utils/cn.js';

const headingVariants = cva('font-sans font-semibold text-[var(--foreground)]', {
  variants: {
    level: {
      display: 'text-[clamp(2.25rem,4vw,3rem)] leading-[1.08] tracking-[-0.03em]',
      page: 'text-[clamp(1.625rem,2.4vw,2rem)] leading-[1.15] tracking-[-0.025em]',
      section: 'text-[clamp(1.125rem,1.5vw,1.375rem)] leading-[1.25] tracking-[-0.02em]',
      card: 'text-[0.9375rem] leading-[1.35] tracking-[-0.01em]',
    },
  },
  defaultVariants: {
    level: 'section',
  },
});

export interface HeadingProps
  extends HTMLAttributes<HTMLHeadingElement>, VariantProps<typeof headingVariants> {
  readonly as?: 'h1' | 'h2' | 'h3' | 'h4';
}

export function Heading({ as = 'h2', level, className, ...props }: HeadingProps) {
  const Tag = as;
  return <Tag className={cn(headingVariants({ level }), className)} {...props} />;
}

const textVariants = cva('font-sans', {
  variants: {
    tone: {
      default: 'text-[var(--foreground)]',
      secondary: 'text-[var(--foreground-secondary)]',
      muted: 'text-[var(--foreground-muted)]',
      subtle: 'text-[var(--foreground-subtle)]',
      danger: 'text-[var(--danger-foreground)]',
      success: 'text-[var(--success-foreground)]',
    },
    size: {
      xs: 'text-xs leading-normal',
      sm: 'text-[0.8125rem] leading-normal',
      default: 'text-sm leading-relaxed',
      lg: 'text-[0.9375rem] leading-relaxed',
    },
  },
  defaultVariants: {
    tone: 'secondary',
    size: 'default',
  },
});

export interface TextProps
  extends HTMLAttributes<HTMLParagraphElement>, VariantProps<typeof textVariants> {}

export function Text({ tone, size, className, ...props }: TextProps) {
  return <p className={cn(textVariants({ tone, size }), className)} {...props} />;
}

export interface MonoTextProps extends HTMLAttributes<HTMLSpanElement> {
  readonly tabular?: boolean;
}

export function MonoText({ tabular = true, className, ...props }: MonoTextProps) {
  return (
    <span
      className={cn(
        'font-mono text-[0.75rem] leading-snug text-[var(--foreground)]',
        tabular && 'tabular-nums',
        className,
      )}
      {...props}
    />
  );
}
