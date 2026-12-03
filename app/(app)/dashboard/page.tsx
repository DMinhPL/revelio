import { DashboardContainer } from '@/screens/dashboard/container';
import type { PageProps } from '@/core/domain/params';

export const metadata = { title: 'Dashboard' };

export default async function Page({ searchParams }: PageProps) {
  return <DashboardContainer searchParams={await searchParams} />;
}
