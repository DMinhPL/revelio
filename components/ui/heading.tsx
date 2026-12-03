import clsx from 'clsx';
import { createElement } from 'react';
import type { ComponentProps, ReactNode } from 'react';

type HeadingProps = {
  as?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
  children: ReactNode;
} & Omit<ComponentProps<'h1'>, 'children'>;

export function Heading({ as = 'h2', className, children, ...props }: HeadingProps) {
  return createElement(as, { className: clsx('heading', className), ...props }, children);
}
