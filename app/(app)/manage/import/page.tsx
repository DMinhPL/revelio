import { ManageImport } from '@/screens/manage/import';
import type { PageProps } from '@/core/domain/params';

export const metadata = { title: 'Import & sync' };

export default async function Page({ searchParams }: PageProps) {
  return <ManageImport searchParams={await searchParams} />;
}
