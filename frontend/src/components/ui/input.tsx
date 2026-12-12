import * as React from 'react';
import { Input as InputPrimitive } from '@base-ui/react/input';
import { cn } from 'cn';

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        'h-[36px] w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--line-strong)] bg-[var(--surface)] px-[12px] text-[14px] text-[var(--ink)] transition-colors placeholder:text-[var(--ink-3)] focus-visible:border-[var(--action)] disabled:cursor-not-allowed disabled:bg-[var(--surface-2)] disabled:opacity-60 aria-[invalid=true]:border-[var(--negative)]',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
