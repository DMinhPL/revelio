import { CalendarContainer } from '@/screens/calendar/container';
import type { PageProps } from '@/core/domain/params';

export const metadata = { title: 'Calendar' };

export default async function Page({ searchParams }: PageProps) {
  return <CalendarContainer searchParams={await searchParams} />;
}
