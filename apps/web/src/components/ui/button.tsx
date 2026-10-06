import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';
type ButtonSize = 'default' | 'compact' | 'large' | 'icon';
type ButtonProps = React.ComponentProps<'button'> & {
  href?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
};

const variants: Record<ButtonVariant, string> = {
  primary: [
    'bg-primary text-primary-foreground hover:bg-muted',
    'disabled:cursor-not-allowed disabled:border disabled:border-line',
    'disabled:bg-soft disabled:text-muted',
  ].join(' '),
  secondary:
    'border border-line bg-paper text-ink hover:border-ink disabled:cursor-not-allowed disabled:text-muted',
  quiet:
    'bg-soft text-ink hover:bg-line disabled:cursor-not-allowed disabled:text-muted',
  danger:
    'border border-line bg-paper text-not-yet hover:bg-soft disabled:cursor-not-allowed disabled:text-muted',
};

const sizes: Record<ButtonSize, string> = {
  default: 'min-h-11 px-4',
  compact: 'min-h-9 px-3 text-xs',
  large: 'min-h-12 px-5',
  icon: 'min-h-11 min-w-11 px-0',
};

export function Button({
  href,
  variant = 'primary',
  size = 'default',
  className,
  ...props
}: ButtonProps) {
  const classes = cn(
    'inline-flex items-center justify-center rounded-control font-semibold transition-colors',
    variants[variant],
    sizes[size],
    className,
  );
  if (href)
    return (
      <Link href={href} className={classes}>
        {props.children}
      </Link>
    );
  return <button className={classes} {...props} />;
}
