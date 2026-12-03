import Link from 'next/link';
import type { Paged } from '@/core/domain/pagination';
import type { SearchParams } from '@/core/domain/params';

function href(params: SearchParams, key: string, page: number, pageSize: number, anchor?: string) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    const values = Array.isArray(value) ? value : [value];
    for (const item of values)
      if (item !== undefined && name !== key && name !== 'per') query.append(name, item);
  }
  query.set(key, String(page));
  query.set('per', String(pageSize));
  return `?${query.toString()}${anchor ? `#${anchor}` : ''}`;
}

export function Pagination<T>({
  paged,
  params,
  paramKey = 'page',
  anchor,
}: {
  paged: Paged<T>;
  params: SearchParams;
  paramKey?: string;
  anchor?: string;
}) {
  if (paged.total <= paged.pageSize) return null;
  const pages = Array.from({ length: paged.pages }, (_, index) => index + 1).filter(
    (page) => page === 1 || page === paged.pages || Math.abs(page - paged.page) <= 1,
  );
  const start = (paged.page - 1) * paged.pageSize + 1;
  const end = Math.min(paged.total, paged.page * paged.pageSize);
  return (
    <nav
      className="pagination mt-4 flex flex-wrap items-center gap-1 text-[13px]"
      aria-label="Pagination"
    >
      {paged.page > 1 && (
        <Link
          className="pagination__link btn btn-ghost btn-sm"
          href={href(params, paramKey, paged.page - 1, paged.pageSize, anchor)}
        >
          ‹
        </Link>
      )}
      {pages.map((page, index) => (
        <span key={page} className="contents">
          {index > 0 && page - pages[index - 1]! > 1 && (
            <span className="pagination__ellipsis px-1">…</span>
          )}
          <Link
            className={`pagination__link btn btn-ghost btn-sm ${page === paged.page ? 'pagination__link--current bg-primary/10 text-primary' : ''}`}
            aria-current={page === paged.page ? 'page' : undefined}
            href={href(params, paramKey, page, paged.pageSize, anchor)}
          >
            {page}
          </Link>
        </span>
      ))}
      {paged.page < paged.pages && (
        <Link
          className="pagination__link btn btn-ghost btn-sm"
          href={href(params, paramKey, paged.page + 1, paged.pageSize, anchor)}
        >
          ›
        </Link>
      )}
      <span className="pagination__summary ml-2 text-ink-2/70">
        {start}–{end} of {paged.total}
      </span>
      <span className="ml-auto flex items-center gap-1 text-ink-2/70">
        Per page{' '}
        {([10, 20, 50, 100] as const).map((size) => (
          <Link
            key={size}
            className={`pagination__size btn btn-ghost btn-sm ${size === paged.pageSize ? 'bg-primary/10 text-primary' : ''}`}
            href={href(params, paramKey, 1, size, anchor)}
          >
            {size}
          </Link>
        ))}
      </span>
    </nav>
  );
}
