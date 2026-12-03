import Link from 'next/link';
import { exportWorkbook } from '@/core/actions/export';
import { Page } from '@/components/layout/page';
import { PageHeader, Section } from '@/components/layout/page-header';
import { parts, todayVN } from '@/core/domain/dates';
import { ExportButton } from './export-button';

export function SettingsView({ email }: { email: string }) {
  const year = parts(todayVN()).year;
  return (
    <Page className="settings">
      <PageHeader
        className="settings__header"
        title="Settings"
        subtitle={`Signed in as ${email}`}
      />
      <Section className="settings__export" title="Export">
        <p className="settings__export-hint mb-3 text-[14px] text-ink-2/80">
          Download a year as .xlsx in the month-sheet layout, so you can go back to Excel any time.
        </p>
        <ExportButton action={exportWorkbook} defaultYear={year} />
      </Section>
      <Section className="settings__aliases" title="Aliases">
        <p className="settings__aliases-hint text-[14px] text-ink-2/80">
          Names used in the workbook (<code>cas</code>, <code>Ambigous cost</code>,{' '}
          <code>Dept</code>…) map through aliases. Edit them on{' '}
          <Link className="settings__wallets-link text-primary" href="/manage/wallets">
            Wallet setup
          </Link>{' '}
          and{' '}
          <Link className="settings__categories-link text-primary" href="/manage/categories">
            Categories & groups
          </Link>
          .
        </p>
      </Section>
      <Section className="settings__backup" title="Backup">
        <p className="settings__backup-hint text-[14px] text-ink-2/80">
          Run <code>pnpm db:backup</code> on the host: it writes a <code>pg_dump</code> of the
          finance schema into <code>./backups</code>. Schedule it daily (Task Scheduler / cron).
        </p>
      </Section>
      <Section className="settings__format" title="Format">
        <p className="settings__format-hint text-[14px] text-ink-2/80">
          Amounts: whole VND, <code>1.234.567 ₫</code> (vi-VN). Dates: Asia/Ho_Chi_Minh. Sign: −
          money out of the wallet, + money in.
        </p>
      </Section>
    </Page>
  );
}
