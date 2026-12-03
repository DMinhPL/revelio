import clsx from 'clsx';
import { Amount, CategoryIcon, TypeBadge } from './amount';
import { formatDate } from '@/core/domain/format';

export type TxnRowData = {
  id: number;
  txn_date: string;
  description: string;
  note: string | null;
  amount: string;
  txn_type: string;
  wallet: string;
  category: string | null;
  group_color: string | null;
  voided_at?: string | null;
};

/** TxnRow from the design: group-color icon, title, "date • category • wallet" meta, amount right. */
export function TxnRow({
  t,
  showDate = true,
  actions,
  className,
}: {
  t: TxnRowData;
  showDate?: boolean;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        'txn-row',
        `txn-row--${t.txn_type.replace('_', '-')}`,
        t.voided_at && 'txn-row--voided opacity-45',
        'flex items-center gap-4 py-3',
        className,
      )}
    >
      <CategoryIcon color={t.group_color} label={t.category ?? t.txn_type} />
      <div className="txn-row__body min-w-0 flex-1">
        <div
          className={clsx(
            'txn-row__title flex items-center gap-2 truncate text-[15px] font-medium text-ink',
            t.voided_at && 'line-through',
          )}
        >
          <span className="txn-row__description truncate">
            {t.description || t.category || '—'}
          </span>
          {t.note && (
            <span title={t.note} className="txn-row__note cursor-help text-[12px] text-ink-2/50">
              ✎
            </span>
          )}
          {t.txn_type !== 'expense' && t.txn_type !== 'income' && <TypeBadge type={t.txn_type} />}
        </div>
        <div className="txn-row__meta truncate text-[13px] text-ink-2/50">
          {[showDate ? formatDate(t.txn_date) : null, t.category, t.wallet]
            .filter(Boolean)
            .join(' • ')}
        </div>
      </div>
      <div className="txn-row__amount text-right text-[15px] font-semibold">
        <Amount value={t.amount} />
      </div>
      {actions && <div className="txn-row__actions">{actions}</div>}
    </div>
  );
}
