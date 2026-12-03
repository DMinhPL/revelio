import { ManageYears } from '@/screens/manage/years';
import type { PageProps } from '@/core/domain/params';

export const metadata = { title: 'Year setup' };

export default async function Page({ searchParams }: PageProps) {
  return <ManageYears searchParams={await searchParams} />;
}
