import clsx from 'clsx';
import type { ComponentProps } from 'react';

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={clsx('input', className)} {...props} />;
}
