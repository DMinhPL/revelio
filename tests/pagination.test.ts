import { describe, expect, it } from 'vitest';
import { paginateArray, parsePage, toPaged } from '@/core/domain/pagination';

describe('pagination', () => {
  it('parses valid page and size values', () => {
    expect(parsePage({ page: '3', per: '50' })).toEqual({ page: 3, pageSize: 50, offset: 100 });
  });

  it('uses safe defaults for invalid page values', () => {
    expect(parsePage({ page: '-2', per: '25' })).toEqual({ page: 1, pageSize: 10, offset: 0 });
  });

  it('clamps arrays beyond their final page', () => {
    expect(paginateArray([1, 2, 3], { page: 8, pageSize: 10, offset: 70 })).toMatchObject({
      rows: [1, 2, 3],
      total: 3,
      page: 1,
      pages: 1,
    });
  });

  it('returns page metadata for server-paged results', () => {
    expect(toPaged(['x'], 41, { page: 3, pageSize: 20, offset: 40 })).toMatchObject({
      total: 41,
      page: 3,
      pages: 3,
    });
  });
});
