import { CardsContainer } from '@/screens/cards/container';
import type { PageProps } from '@/core/domain/params';

export const metadata = { title: 'Credit cards' };

export default async function Page({ searchParams }: PageProps) {
  return <CardsContainer searchParams={await searchParams} />;
}
