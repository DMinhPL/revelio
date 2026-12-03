export type SearchParams = Record<string, string | string[] | undefined>;

export const sp = (p: SearchParams, key: string): string | undefined => {
  const v = p[key];
  return Array.isArray(v) ? v[0] : v || undefined;
};

/** "1,4,7" or repeated keys → [1, 4, 7] */
export const spIds = (p: SearchParams, key: string): number[] => {
  const v = p[key];
  const list = Array.isArray(v) ? v : v ? v.split(',') : [];
  return list.map(Number).filter((n) => Number.isInteger(n) && n > 0);
};

export const spList = (p: SearchParams, key: string): string[] => {
  const v = p[key];
  return (Array.isArray(v) ? v : v ? v.split(',') : []).filter(Boolean);
};

export type PageProps = { searchParams: Promise<SearchParams> };
