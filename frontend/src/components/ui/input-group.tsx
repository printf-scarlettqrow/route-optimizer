import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'cn';

function InputGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="input-group"
      role="group"
      className={cn(
        'relative flex h-[36px] w-full min-w-0 items-center rounded-[var(--radius-control)] border border-[var(--line-strong)] bg-[var(--surface)] transition-colors focus-within:border-[var(--action)]',
        className,
      )}
      {...props}
    />
  );
}

const inputGroupAddonVariants = cva(
  "flex h-auto cursor-text items-center justify-center gap-2 text-[14px] text-[var(--ink-3)] select-none [&>svg:not([class*='size-'])]:size-[16px]",
  {
    variants: {
      align: {
        'inline-start': 'order-first pr-[8px] pl-[12px]',
        'inline-end': 'order-last pr-[12px] pl-[8px]',
      },
    },
    defaultVariants: {
      align: 'inline-start',
    },
  },
);

function InputGroupAddon({
  className,
  align = 'inline-start',
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof inputGroupAddonVariants>) {
  return (
    <div
      role="group"
      data-slot="input-group-addon"
      data-align={align}
      className={cn(inputGroupAddonVariants({ align }), className)}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) {
          return;
        }
        e.currentTarget.parentElement?.querySelector('input')?.focus();
      }}
      {...props}
    />
  );
}

export { InputGroup, InputGroupAddon };
