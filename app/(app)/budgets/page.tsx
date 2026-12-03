import { BudgetsContainer } from '@/screens/budgets/container';
import type { PageProps } from '@/core/domain/params';

export const metadata = { title: 'Budgets' };

export default async function Page({ searchParams }: PageProps) {
  return <BudgetsContainer searchParams={await searchParams} />;
}
