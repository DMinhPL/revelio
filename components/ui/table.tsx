import clsx from 'clsx';
import type { ComponentProps } from 'react';

export function Table({ className, ...props }: ComponentProps<'table'>) {
  return <table className={clsx('tbl', className)} {...props} />;
}
