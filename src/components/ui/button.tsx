import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-white hover:bg-accent-hover shadow-[0_1px_2px_rgba(28,31,29,0.08)]',
        secondary:
          'bg-surface-subtle text-ink border border-border hover:bg-[#e8e5dc]',
        outline:
          'bg-surface text-ink border border-border-strong/70 hover:bg-surface-subtle hover:border-border-strong',
        ghost: 'text-ink-muted hover:bg-surface-subtle hover:text-ink',
        danger: 'bg-danger text-white hover:bg-[#931c13]',
      },
      size: {
        sm: 'min-h-[40px] sm:min-h-[36px] px-3 text-xs',
        md: 'min-h-[44px] sm:min-h-[40px] px-4 text-sm',
        lg: 'min-h-[44px] px-5 text-sm',
        icon: 'min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] p-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, type = 'button', ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        ref={ref}
        type={asChild ? undefined : type}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';
