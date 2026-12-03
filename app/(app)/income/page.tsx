import { IncomeContainer } from '@/screens/income/container';
import type { PageProps } from '@/core/domain/params';

export const metadata = { title: 'Income' };

export default async function Page({ searchParams }: PageProps) {
  return <IncomeContainer searchParams={await searchParams} />;
}
