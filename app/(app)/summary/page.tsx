import { OverviewSummary } from '@/screens/summary/overview';
import type { PageProps } from '@/core/domain/params';

export const metadata = { title: 'Overview summary' };

export default async function Page({ searchParams }: PageProps) {
  return <OverviewSummary searchParams={await searchParams} />;
}
