export const PAGE_SIZES = [10, 20, 50, 100] as const;

export type PageSize = (typeof PAGE_SIZES)[number];

export type PageRequest = {
  page: number;
  pageSize: PageSize;
  offset: number;
};

export type Paged<T> = {
  rows: T[];
  total: number;
  page: number;
  pageSize: PageSize;
  pages: number;
};

type SearchParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function positiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function parsePage(params: SearchParams, key = 'page'): PageRequest {
  const page = positiveInt(first(params[key]), 1);
  const requestedSize = positiveInt(first(params.per), PAGE_SIZES[0]);
  const pageSize = (PAGE_SIZES as readonly number[]).includes(requestedSize)
    ? (requestedSize as PageSize)
    : PAGE_SIZES[0];
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function toPaged<T>(rows: T[], total: number, request: PageRequest): Paged<T> {
  const pages = Math.max(1, Math.ceil(total / request.pageSize));
  const page = Math.min(request.page, pages);
  return { rows, total, page, pageSize: request.pageSize, pages };
}

export function paginateArray<T>(items: T[], request: PageRequest): Paged<T> {
  const pages = Math.max(1, Math.ceil(items.length / request.pageSize));
  const page = Math.min(request.page, pages);
  const offset = (page - 1) * request.pageSize;
  return {
    rows: items.slice(offset, offset + request.pageSize),
    total: items.length,
    page,
    pageSize: request.pageSize,
    pages,
  };
}
