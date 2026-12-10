import type { PageMetaRes } from '../services/testRunService';
import { validationError } from './http';

// OpenAPI의 query parameter 규칙. 범위를 벗어난 값은 400이다.

const integerParam = (query: URLSearchParams, name: string, min: number, max: number) => {
  const raw = query.get(name);
  if (raw === null) return undefined;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value < min || value > max) {
    throw validationError(name, `${name}의 값이 허용 범위를 벗어났습니다.`);
  }
  return value;
};

export const countParam = (query: URLSearchParams, name: string) => (
  integerParam(query, name, 0, Number.MAX_SAFE_INTEGER)
);

export const idParam = (query: URLSearchParams, name: string) => (
  integerParam(query, name, 1, Number.MAX_SAFE_INTEGER)
);

export const textParam = (query: URLSearchParams, name: string) => {
  const value = query.get(name);
  if (value === null) return undefined;
  if (!value.trim()) throw validationError(name, `${name}은 공백일 수 없습니다.`);
  return value;
};

export const dateParam = (query: URLSearchParams, name: string) => {
  const value = query.get(name);
  if (value === null) return undefined;
  const time = Date.parse(value);
  if (Number.isNaN(time)) throw validationError(name, `${name}은 date-time이어야 합니다.`);
  return time;
};

export const enumListParam = <T extends string>(
  query: URLSearchParams,
  name: string,
  allowed: readonly T[],
): T[] => query.getAll(name).map((value) => {
  if (!allowed.includes(value as T)) throw validationError(name, `${name}에 허용되지 않은 값입니다.`);
  return value as T;
});

export const enumParam = <T extends string>(
  query: URLSearchParams,
  name: string,
  allowed: readonly T[],
): T | undefined => enumListParam(query, name, allowed)[0];

export const containsText = (value: string, needle: string | undefined) => (
  needle === undefined || value.toLowerCase().includes(needle.toLowerCase())
);

export const withinCreated = (createdAt: string, query: URLSearchParams) => {
  const from = dateParam(query, 'createdFrom');
  const to = dateParam(query, 'createdTo');
  const time = Date.parse(createdAt);
  return (from === undefined || time >= from) && (to === undefined || time < to);
};

export type Sort = [field: string, direction: 'asc' | 'desc'];

export const sortParam = (query: URLSearchParams, fields: readonly string[]): Sort[] => (
  query.getAll('sort').map((entry) => {
    const [field, direction, ...rest] = entry.split(',');
    if (!fields.includes(field) || (direction !== 'asc' && direction !== 'desc') || rest.length > 0) {
      throw validationError('sort', '허용되지 않은 정렬 조건입니다.');
    }
    return [field, direction];
  })
);

/** null은 정렬 방향과 무관하게 마지막이다. */
export const sortItems = <T,>(
  items: T[],
  sorts: Sort[],
  valueOf: (item: T, field: string) => string | number | null,
) => [...items].sort((left, right) => {
  for (const [field, direction] of sorts) {
    const a = valueOf(left, field);
    const b = valueOf(right, field);
    if (a === b) continue;
    if (a === null) return 1;
    if (b === null) return -1;
    const order = typeof a === 'string' ? a.localeCompare(String(b)) : a - Number(b);
    if (order !== 0) return direction === 'asc' ? order : -order;
  }
  return 0;
});

export const paginate = <T,>(items: T[], query: URLSearchParams): { items: T[]; page: PageMetaRes } => {
  const number = integerParam(query, 'page', 1, Number.MAX_SAFE_INTEGER) ?? 1;
  const size = integerParam(query, 'size', 1, 100) ?? 20;
  const totalPages = Math.ceil(items.length / size);
  return {
    items: items.slice((number - 1) * size, number * size),
    page: {
      number,
      size,
      totalElements: items.length,
      totalPages,
      hasPrevious: number > 1,
      hasNext: number < totalPages,
    },
  };
};
