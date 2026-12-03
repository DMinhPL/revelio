import { ExpensesContainer } from '@/screens/expenses/container';
import type { PageProps } from '@/core/domain/params';

export const metadata = { title: 'Expenses' };

export default async function Page({ searchParams }: PageProps) {
  return <ExpensesContainer searchParams={await searchParams} />;
}
