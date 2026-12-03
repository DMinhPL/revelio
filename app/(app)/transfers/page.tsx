import { TransfersContainer } from '@/screens/transfers/container';
import type { PageProps } from '@/core/domain/params';

export const metadata = { title: 'Transfers' };

export default async function Page({ searchParams }: PageProps) {
  return <TransfersContainer searchParams={await searchParams} />;
}
