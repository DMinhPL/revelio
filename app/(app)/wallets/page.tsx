import { WalletsContainer } from '@/screens/wallets/container';
import type { PageProps } from '@/core/domain/params';

export const metadata = { title: 'Wallets' };

export default async function Page({ searchParams }: PageProps) {
  return <WalletsContainer searchParams={await searchParams} />;
}
