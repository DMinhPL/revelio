import { GroupSummary } from '@/screens/summary/groups';
import type { PageProps } from '@/core/domain/params';

export const metadata = { title: 'Group summary' };

export default async function Page({ searchParams }: PageProps) {
  return <GroupSummary searchParams={await searchParams} />;
}
