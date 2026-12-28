import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type LabelHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';
import * as SelectPrimitive from '@radix-ui/react-select';
import * as SliderPrimitive from '@radix-ui/react-slider';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';

const controlBaseClass = [
  'w-full min-w-0 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--background)]',
  'px-3 text-sm text-[var(--foreground)] placeholder:text-[var(--foreground-subtle)]',
  'transition-colors duration-[var(--duration-fast)]',
  'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--focus-ring)]',
  'disabled:cursor-not-allowed disabled:opacity-50',
  'read-only:bg-[var(--surface)] read-only:text-[var(--foreground-secondary)]',
  'aria-[invalid=true]:border-[var(--danger)]',
].join(' ');

export interface FormFieldProps {
  readonly children: ReactNode;
  readonly className?: string;
}

export function FormField({ children, className }: FormFieldProps) {
  return <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>{children}</div>;
}

export interface FieldLabelProps extends LabelHTMLAttributes<HTMLLabelElement> {
  readonly required?: boolean;
}

export function FieldLabel({ required, className, children, ...props }: FieldLabelProps) {
  return (
    <label
      className={cn(
        'text-[0.8125rem] font-medium leading-tight text-[var(--foreground-secondary)]',
        className,
      )}
      {...props}
    >
      {children}
      {required ? (
        <span aria-hidden="true" className="ml-1 text-[var(--danger-foreground)]">
          *
        </span>
      ) : null}
    </label>
  );
}

export function FieldDescription({
  id,
  children,
  className,
}: {
  readonly id?: string;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <p id={id} className={cn('text-xs leading-relaxed text-[var(--foreground-muted)]', className)}>
      {children}
    </p>
  );
}

export function FieldError({
  id,
  children,
  className,
}: {
  readonly id?: string;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <p
      id={id}
      role="alert"
      className={cn(
        'flex items-center gap-1.5 text-xs leading-snug text-[var(--danger-foreground)]',
        className,
      )}
    >
      <Icon name="alert" size={13} />
      <span>{children}</span>
    </p>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  readonly invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = 'text', invalid, ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      aria-invalid={invalid || props['aria-invalid']}
      className={cn(controlBaseClass, 'h-[var(--control-default)]', className)}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  readonly invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, invalid, rows = 3, ...props }, ref) => (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={invalid || props['aria-invalid']}
      className={cn(controlBaseClass, 'min-h-[5.5rem] resize-y py-2.5 leading-relaxed', className)}
      {...props}
    />
  ),
);
Textarea.displayName = 'Textarea';

export const NumberInput = forwardRef<HTMLInputElement, Omit<InputProps, 'type'>>(
  ({ className, ...props }, ref) => (
    <Input ref={ref} type="number" className={cn('font-mono tabular-nums', className)} {...props} />
  ),
);
NumberInput.displayName = 'NumberInput';

export interface SearchInputProps extends Omit<InputProps, 'type'> {
  readonly onClear?: () => void;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
  ({ className, value, onClear, ...props }, ref) => {
    const hasValue = typeof value === 'string' ? value.length > 0 : Boolean(value);

    return (
      <div className="relative min-w-0">
        <Icon
          name="search"
          size={15}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--foreground-subtle)]"
        />
        <Input
          ref={ref}
          type="search"
          value={value}
          className={cn('pl-9', hasValue && onClear && 'pr-9', className)}
          {...props}
        />
        {hasValue && onClear ? (
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear search"
            className="absolute top-1/2 right-2 -translate-y-1/2 rounded-[var(--radius-xs)] p-1 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
          >
            <Icon name="close" size={13} />
          </button>
        ) : null}
      </div>
    );
  },
);
SearchInput.displayName = 'SearchInput';

export interface CheckboxProps {
  readonly id?: string;
  readonly checked?: boolean | 'indeterminate';
  readonly defaultChecked?: boolean;
  readonly onCheckedChange?: (checked: boolean | 'indeterminate') => void;
  readonly disabled?: boolean;
  readonly required?: boolean;
  readonly invalid?: boolean;
  readonly name?: string;
  readonly className?: string;
  readonly 'aria-label'?: string;
  readonly 'aria-describedby'?: string;
}

export function Checkbox({ invalid, className, ...props }: CheckboxProps) {
  return (
    <CheckboxPrimitive.Root
      aria-invalid={invalid || undefined}
      className={cn(
        'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border border-[var(--border-strong)] bg-[var(--background)] text-[var(--primary-foreground)]',
        'transition-colors duration-[var(--duration-fast)]',
        'data-[state=checked]:border-[var(--primary)] data-[state=checked]:bg-[var(--primary)]',
        'disabled:cursor-not-allowed disabled:opacity-50',
        invalid && 'border-[var(--danger)]',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center">
        <Icon name="check" size={12} strokeWidth={2.5} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export interface RadioGroupProps {
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  readonly disabled?: boolean;
  readonly name?: string;
  readonly className?: string;
  readonly 'aria-label'?: string;
  readonly children: ReactNode;
}

export function RadioGroup({ className, ...props }: RadioGroupProps) {
  return <RadioGroupPrimitive.Root className={cn('grid gap-2', className)} {...props} />;
}

export interface RadioGroupItemProps {
  readonly value: string;
  readonly id?: string;
  readonly disabled?: boolean;
  readonly className?: string;
}

export function RadioGroupItem({ className, ...props }: RadioGroupItemProps) {
  return (
    <RadioGroupPrimitive.Item
      className={cn(
        'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--background)]',
        'data-[state=checked]:border-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator className="h-2 w-2 rounded-full bg-[var(--primary)]" />
    </RadioGroupPrimitive.Item>
  );
}

export interface SwitchProps {
  readonly id?: string;
  readonly checked?: boolean;
  readonly defaultChecked?: boolean;
  readonly onCheckedChange?: (checked: boolean) => void;
  readonly disabled?: boolean;
  readonly required?: boolean;
  readonly name?: string;
  readonly 'aria-label'?: string;
  readonly 'aria-describedby'?: string;
  readonly className?: string;
}

export function Switch({ className, ...props }: SwitchProps) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-0.5',
        'transition-colors duration-[var(--duration-fast)] data-[state=checked]:border-[var(--primary)] data-[state=checked]:bg-[var(--primary)]',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block h-3.5 w-3.5 rounded-full bg-[var(--foreground)] transition-transform duration-[var(--duration-fast)] data-[state=checked]:translate-x-4 data-[state=checked]:bg-[var(--primary-foreground)]" />
    </SwitchPrimitive.Root>
  );
}

export interface SelectOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface SelectProps {
  readonly id?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  readonly options: readonly SelectOption[];
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
  readonly required?: boolean;
  readonly name?: string;
  readonly 'aria-label'?: string;
  readonly 'aria-describedby'?: string;
  readonly className?: string;
}

export function Select({
  id,
  options,
  placeholder = 'Select an option',
  invalid,
  className,
  ...props
}: SelectProps) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;

  return (
    <SelectPrimitive.Root {...props}>
      <SelectPrimitive.Trigger
        id={triggerId}
        aria-invalid={invalid || undefined}
        className={cn(
          controlBaseClass,
          'flex h-[var(--control-default)] items-center justify-between gap-2 text-left',
          className,
        )}
      >
        <SelectPrimitive.Value placeholder={placeholder} />
        <SelectPrimitive.Icon asChild>
          <Icon name="chevronDown" size={14} className="text-[var(--foreground-muted)]" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          className="z-[var(--z-popover)] max-h-64 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] shadow-[var(--shadow-popover)]"
        >
          <SelectPrimitive.Viewport className="p-1">
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option.value}
                value={option.value}
                disabled={option.disabled ?? false}
                className="relative flex cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-xs)] px-2.5 py-2 text-sm text-[var(--foreground-secondary)] outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-40 data-[highlighted]:bg-[var(--surface-hover)] data-[highlighted]:text-[var(--foreground)]"
              >
                <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator>
                  <Icon name="check" size={14} />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export interface SliderProps {
  readonly value?: number[];
  readonly defaultValue?: number[];
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly onValueChange?: (value: number[]) => void;
  readonly disabled?: boolean;
  readonly 'aria-label': string;
  readonly className?: string;
}

export function Slider({
  'aria-label': ariaLabel,
  className,
  min = 0,
  max = 100,
  step = 1,
  ...props
}: SliderProps) {
  return (
    <SliderPrimitive.Root
      min={min}
      max={max}
      step={step}
      className={cn(
        'relative flex h-5 w-full touch-none items-center select-none data-[disabled]:opacity-50',
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-[var(--surface-elevated)]">
        <SliderPrimitive.Range className="absolute h-full bg-[var(--primary)]" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={ariaLabel}
        className="block h-4 w-4 rounded-full border border-[var(--border-strong)] bg-[var(--primary)] shadow-[var(--shadow-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
      />
    </SliderPrimitive.Root>
  );
}
