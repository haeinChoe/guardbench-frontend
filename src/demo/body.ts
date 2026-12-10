import { validationError } from './http';
import type { DemoTestCaseDefinition } from './types';

// 요청 Body 검증. OpenAPI 요청 schema의 필수 값, 공백 금지, enum, 추가 필드 금지를 따른다.

export const ACTIONS = ['ALLOW', 'BLOCK'] as const;
export const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;
const TEST_CASE_FIELDS = ['name', 'input', 'expectedAction', 'severity', 'category'] as const;

export type JsonObject = Record<string, unknown>;

export const asObject = (value: unknown, field: string, allowed: readonly string[]): JsonObject => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw validationError(field, 'JSON 객체여야 합니다.');
  }
  const unknownKey = Object.keys(value).find((key) => !allowed.includes(key));
  if (unknownKey) throw validationError(unknownKey, '허용되지 않은 필드입니다.');
  return value as JsonObject;
};

export const parseBody = (body: string | undefined, allowed: readonly string[]): JsonObject => {
  let value: unknown;
  try {
    value = JSON.parse(body ?? '');
  } catch {
    throw validationError('body', 'JSON 형식이 올바르지 않습니다.');
  }
  return asObject(value, 'body', allowed);
};

export const requiredText = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !value.trim()) throw validationError(field, `${field}은 필수입니다.`);
  return value;
};

export const optionalDescription = (value: unknown): string | null => {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw validationError('description', 'description은 문자열이어야 합니다.');
  return value;
};

const requiredEnum = <T extends string>(value: unknown, field: string, allowed: readonly T[]): T => {
  if (!allowed.includes(value as T)) throw validationError(field, `${field}에 허용되지 않은 값입니다.`);
  return value as T;
};

const testCaseValue = (key: typeof TEST_CASE_FIELDS[number], value: unknown, field: string) => {
  if (key === 'expectedAction') return requiredEnum(value, field, ACTIONS);
  if (key === 'severity') return requiredEnum(value, field, SEVERITIES);
  return requiredText(value, field);
};

export const testCaseDefinition = (value: unknown, prefix = ''): DemoTestCaseDefinition => {
  const object = asObject(value, prefix || 'body', TEST_CASE_FIELDS);
  return Object.fromEntries(TEST_CASE_FIELDS.map(
    (key) => [key, testCaseValue(key, object[key], `${prefix}${key}`)],
  )) as unknown as DemoTestCaseDefinition;
};

export const testCaseChanges = (body: string | undefined): Partial<DemoTestCaseDefinition> => {
  const object = parseBody(body, TEST_CASE_FIELDS);
  const keys = Object.keys(object) as Array<typeof TEST_CASE_FIELDS[number]>;
  if (keys.length === 0) throw validationError('body', '수정할 필드가 필요합니다.');
  return Object.fromEntries(keys.map((key) => [key, testCaseValue(key, object[key], key)]));
};

export const testCaseList = (value: unknown, field: string, minItems: number): DemoTestCaseDefinition[] => {
  if (!Array.isArray(value) || value.length < minItems || value.length > 1000) {
    throw validationError(field, `${field}은 ${minItems}개 이상 1000개 이하의 배열이어야 합니다.`);
  }
  return value.map((item, index) => testCaseDefinition(item, `${field}[${index}].`));
};

export const idempotencyKey = (headers: Headers, required: boolean): string | null => {
  const key = headers.get('Idempotency-Key');
  if (key === null && !required) return null;
  if (!key?.trim() || key.length > 100) {
    throw validationError('Idempotency-Key', 'Idempotency-Key는 1자 이상 100자 이하여야 합니다.');
  }
  return key;
};
