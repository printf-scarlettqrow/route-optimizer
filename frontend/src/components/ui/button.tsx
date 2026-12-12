import { Button as ButtonPrimitive } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'cn';

// Tailwind v3 with an empty theme: colours come from the DESIGN.md tokens via arbitrary values.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-[6px] whitespace-nowrap rounded-[var(--radius-control)] border border-transparent text-[14px] font-medium transition-colors select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[16px]",
  {
    variants: {
      variant: {
        default: 'bg-[var(--action)] text-white hover:bg-[var(--action-hover)]',
        outline:
          'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-2)] aria-expanded:bg-[var(--surface-2)]',
        secondary:
          'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-2)]',
        ghost:
          'bg-transparent text-[var(--action-ink)] hover:bg-[var(--action-tint)] aria-expanded:bg-[var(--action-tint)]',
        destructive:
          'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--negative)] hover:bg-[var(--negative-tint)]',
        link: 'bg-transparent text-[var(--action-ink)] underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-[36px] px-[14px]',
        xs: "h-[28px] gap-1 px-[8px] text-[12px] [&_svg:not([class*='size-'])]:size-[12px]",
        sm: "h-[32px] gap-1 px-[10px] text-[13px] [&_svg:not([class*='size-'])]:size-[14px]",
        lg: 'h-[40px] px-[16px]',
        icon: 'size-[36px]',
        'icon-xs': "size-[28px] [&_svg:not([class*='size-'])]:size-[12px]",
        'icon-sm': 'size-[32px]',
        'icon-lg': 'size-[40px]',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button };
