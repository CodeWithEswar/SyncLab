import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';

export const buttonVariants = cva(
  [
    'relative inline-flex max-w-full items-center justify-center gap-2 whitespace-normal [overflow-wrap:anywhere] leading-tight',
    'rounded-[var(--radius-button)] font-medium transition-colors duration-[var(--duration-fast)]',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
    'disabled:pointer-events-none disabled:opacity-55 aria-disabled:pointer-events-none aria-disabled:opacity-55 select-none cursor-pointer',
  ].join(' '),
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--primary)] text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] border border-transparent',
        secondary:
          'bg-[var(--secondary)] text-[var(--secondary-foreground)] hover:bg-[var(--active)] border border-transparent',
        outline:
          'bg-transparent text-[var(--interactive-foreground)] border border-[var(--interactive-outline)] hover:bg-[var(--selected-background)]/40',
        ghost:
          'bg-transparent text-[var(--foreground-secondary)] border border-transparent hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
        destructive:
          'bg-[var(--danger-bg)] text-[var(--danger-foreground)] border border-[var(--danger-border)] hover:bg-[var(--destructive)] hover:text-[var(--destructive-foreground)]',
        link: 'bg-transparent text-[var(--foreground)] underline-offset-4 hover:underline border border-transparent px-0 h-auto',
        icon: 'bg-transparent text-[var(--foreground-muted)] border border-transparent hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] px-0',
      },
      size: {
        compact: 'min-h-[var(--control-compact)] rounded-[var(--radius-navigation)] px-2.5 text-xs',
        sm: 'min-h-[var(--control-sm)] px-3 text-[0.8125rem]',
        default: 'min-h-[var(--control-default)] px-3.5 text-sm',
        lg: 'min-h-[var(--control-lg)] px-5 text-[0.9375rem]',
      },
    },
    compoundVariants: [
      {
        variant: 'icon',
        size: 'compact',
        className: 'shrink-0 w-[var(--control-compact)] rounded-[var(--radius-navigation)] px-0',
      },
      {
        variant: 'icon',
        size: 'sm',
        className: 'shrink-0 w-[var(--control-sm)] rounded-[var(--radius-navigation)] px-0',
      },
      {
        variant: 'icon',
        size: 'default',
        className: 'shrink-0 w-[var(--control-default)] rounded-[var(--radius-icon-button)] px-0',
      },
      {
        variant: 'icon',
        size: 'lg',
        className: 'shrink-0 w-[var(--control-lg)] rounded-[var(--radius-icon-button)] px-0',
      },
      { variant: 'link', size: 'compact', className: 'h-auto min-h-6 px-0' },
      { variant: 'link', size: 'sm', className: 'h-auto min-h-6 px-0' },
      { variant: 'link', size: 'default', className: 'h-auto min-h-6 px-0' },
      { variant: 'link', size: 'lg', className: 'h-auto min-h-6 px-0' },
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
  /** Optional concise pending label shown beside the spinner (e.g. `Archiving…`, `Deleting…`). */
  readonly loadingText?: string;
  readonly leadingIcon?: ReactNode;
  readonly trailingIcon?: ReactNode;
}

/**
 * Primary SyncLab button component preserving dimensions during loading states.
 * Supports optional `loadingText` so async actions announce their exact verb
 * (e.g. `Archiving…`, `Deleting…`, `Restoring…`) with `aria-busy` and spinner.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      loadingText,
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
          {...props}
          aria-disabled={isDisabled || undefined}
          aria-busy={loading || undefined}
          tabIndex={isDisabled ? -1 : props.tabIndex}
          onClickCapture={
            isDisabled
              ? (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }
              : props.onClickCapture
          }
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
        {loading && loadingText ? (
          <span className="inline-flex min-w-0 items-center justify-center gap-2 whitespace-nowrap">
            <Icon name="loading" size={14} className="shrink-0 animate-spin" aria-hidden="true" />
            <span>{loadingText}</span>
          </span>
        ) : (
          <>
            <span
              className={cn(
                'inline-flex min-w-0 items-center justify-center gap-2',
                loading && 'opacity-0',
              )}
            >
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
          </>
        )}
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
