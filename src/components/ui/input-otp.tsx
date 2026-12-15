'use client';

import * as React from 'react';
import { OTPInput, OTPInputContext } from 'input-otp';
import { cn } from '@/lib/utils';

function InputOTP({
  className,
  containerClassName,
  ...props
}: React.ComponentProps<typeof OTPInput> & {
  containerClassName?: string;
}) {
  return (
    <OTPInput
      data-slot="input-otp"
      containerClassName={cn(
        'flex items-center gap-2 has-disabled:opacity-50',
        containerClassName,
      )}
      className={cn('disabled:cursor-not-allowed', className)}
      {...props}
    />
  );
}

function InputOTPGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex items-center', className)} {...props} />;
}

function InputOTPSlot({
  index,
  className,
  ...props
}: React.ComponentProps<'div'> & { index: number }) {
  const context = React.useContext(OTPInputContext);
  const slot = context?.slots[index];

  return (
    <div
      data-active={slot?.isActive}
      className={cn(
        'relative flex h-11 w-10 items-center justify-center border-y border-e border-line-field bg-surface text-base text-ink transition-colors first:rounded-s-sm first:border-s last:rounded-e-sm data-[active=true]:z-10 data-[active=true]:border-accent-text',
        className,
      )}
      {...props}
    >
      {slot?.char}
    </div>
  );
}

export { InputOTP, InputOTPGroup, InputOTPSlot };
