import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';

export const buttonVariants = cva(
  [
    'relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap',
    'rounded-[var(--radius-sm)] font-medium transition-colors duration-[var(--duration-fast)]',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
    'disabled:pointer-events-none disabled:opacity-50 select-none cursor-pointer',
  ].join(' '),
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--primary)] text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] border border-transparent',
        secondary:
          'bg-[var(--surface-elevated)] text-[var(--foreground)] hover:bg-[var(--border-strong)] border border-[var(--border)]',
        outline:
          'bg-transparent text-[var(--foreground)] border border-[var(--border-strong)] hover:bg-[var(--surface-hover)]',
        ghost:
          'bg-transparent text-[var(--foreground-secondary)] border border-transparent hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
        destructive:
          'bg-[var(--danger-bg)] text-[var(--danger-foreground)] border border-[var(--danger-border)] hover:bg-[var(--danger)] hover:text-white',
        link: 'bg-transparent text-[var(--foreground)] underline-offset-4 hover:underline border border-transparent px-0 h-auto',
        icon: 'bg-transparent text-[var(--foreground-muted)] border border-transparent hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] px-0',
      },
      size: {
        compact: 'h-[var(--control-compact)] px-2.5 text-xs',
        sm: 'h-[var(--control-sm)] px-3 text-[0.8125rem]',
        default: 'h-[var(--control-default)] px-3.5 text-sm',
        lg: 'h-[var(--control-lg)] px-5 text-[0.9375rem]',
      },
    },
    compoundVariants: [
      { variant: 'icon', size: 'compact', className: 'w-[var(--control-compact)] px-0' },
      { variant: 'icon', size: 'sm', className: 'w-[var(--control-sm)] px-0' },
      { variant: 'icon', size: 'default', className: 'w-[var(--control-default)] px-0' },
      { variant: 'icon', size: 'lg', className: 'w-[var(--control-lg)] px-0' },
      { variant: 'link', size: 'compact', className: 'h-auto px-0' },
      { variant: 'link', size: 'sm', className: 'h-auto px-0' },
      { variant: 'link', size: 'default', className: 'h-auto px-0' },
      { variant: 'link', size: 'lg', className: 'h-auto px-0' },
    ],
    defaultVariants: {
      variant: 'primary',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  readonly asChild?: boolean;
  readonly loading?: boolean;
  readonly leadingIcon?: ReactNode;
  readonly trailingIcon?: ReactNode;
}

/**
 * Primary SyncLab button component preserving dimensions during loading states.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      disabled,
      type = 'button',
      leadingIcon,
      trailingIcon,
      children,
      ...props
    },
    ref,
  ) => {
    const isDisabled = Boolean(disabled || loading);

    if (asChild) {
      return (
        <Slot
          ref={ref}
          className={cn(buttonVariants({ variant, size }), className)}
          aria-disabled={isDisabled || undefined}
          {...props}
        >
          {children}
        </Slot>
      );
    }

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      >
        <span className={cn('inline-flex items-center gap-2', loading && 'opacity-0')}>
          {leadingIcon}
          {children}
          {trailingIcon}
        </span>
        {loading ? (
          <span
            className="pointer-events-none absolute inset-0 inline-flex items-center justify-center"
            aria-hidden="true"
          >
            <Icon name="loading" size={14} className="animate-spin" />
          </span>
        ) : null}
      </button>
    );
  },
);
Button.displayName = 'Button';

export interface IconButtonProps extends Omit<ButtonProps, 'variant' | 'children'> {
  readonly 'aria-label': string;
  readonly icon: ReactNode;
}

/**
 * Accessible icon-only button requiring an explicit `aria-label`.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ icon, size = 'sm', className, ...props }, ref) => (
    <Button ref={ref} variant="icon" size={size} className={className} {...props}>
      {icon}
    </Button>
  ),
);
IconButton.displayName = 'IconButton';
