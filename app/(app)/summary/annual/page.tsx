import { AnnualSummary } from '@/screens/summary/annual';
import type { PageProps } from '@/core/domain/params';

export const metadata = { title: 'Annual dashboard' };

export default async function Page({ searchParams }: PageProps) {
  return <AnnualSummary searchParams={await searchParams} />;
}
