import { MonthlySummary } from '@/screens/summary/monthly';
import type { PageProps } from '@/core/domain/params';

export const metadata = { title: 'Monthly summary' };

export default async function Page({ searchParams }: PageProps) {
  return <MonthlySummary searchParams={await searchParams} />;
}
