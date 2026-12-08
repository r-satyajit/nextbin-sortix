import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { SpinnerGap } from '@phosphor-icons/react';

export type ButtonVariant = 'primary' | 'secondary' | 'destructive' | 'ghost';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  loadingText?: string;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-accent-emerald text-on-emerald border border-accent-emerald hover:bg-accent-emerald-hover hover:border-accent-emerald-hover active:translate-y-px active:brightness-95 focus-visible:ring-accent-emerald',
  secondary:
    'bg-surface-active text-text-primary border border-border-hairline hover:bg-surface-chrome active:translate-y-px active:brightness-95 focus-visible:ring-accent-emerald',
  destructive:
    'bg-red-tint text-red-text border border-accent-red hover:bg-accent-red hover:text-text-primary active:translate-y-px active:brightness-95 focus-visible:ring-accent-red',
  ghost:
    'bg-transparent text-text-secondary border border-transparent hover:bg-surface-active hover:text-text-primary active:translate-y-px focus-visible:ring-accent-emerald',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2 text-xs',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    isLoading = false,
    loadingText,
    disabled = false,
    type = 'button',
    className = '',
    children,
    onClick,
    ...rest
  },
  ref,
) {
  const isDisabled = disabled || isLoading;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={isLoading}
      onClick={isDisabled ? undefined : onClick}
      className={[
        'inline-flex items-center justify-center gap-1.5 rounded font-semibold whitespace-nowrap transition-colors duration-100',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-surface-app',
        'disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {isLoading && (
        <SpinnerGap size={14} weight="bold" className="animate-spin shrink-0" aria-hidden="true" />
      )}
      <span>{isLoading && loadingText ? loadingText : children}</span>
    </button>
  );
});
