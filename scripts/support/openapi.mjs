// OpenAPI 사본으로 응답을 검증하는 테스트 지원 코드.
// 의존성을 늘리지 않으려고 사본이 쓰는 YAML 문법만 읽는다. 모르는 문법과 schema keyword는 실패시킨다.
import { readFileSync } from 'node:fs';

const KEY = /^('(?:[^']|'')*'|"[^"]*"|[^\s'"{[][^:]*?|[^\s'"{[]):(?:\s+(.*))?$/;

const indentOf = (line) => line.length - line.trimStart().length;
const isSkipped = (line) => line.trim() === '' || line.trimStart().startsWith('#');

const plainScalar = (text) => {
  if (text === 'null' || text === '~') return null;
  if (text === 'true' || text === 'false') return text === 'true';
  return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text;
};

const unquote = (text) => {
  if (text.startsWith("'")) return text.slice(1, -1).replaceAll("''", "'");
  if (text.startsWith('"')) return JSON.parse(text);
  return text;
};

/** `{ a: 1 }`, `[a, b]`, 따옴표 문자열과 그 안의 값. */
const parseFlow = (text) => {
  let at = 0;
  const spaces = () => { while (text[at] === ' ') at += 1; };
  const quoted = () => {
    const quote = text[at];
    const pattern = quote === "'" ? /'(?:[^']|'')*'/y : /"(?:[^"\\]|\\.)*"/y;
    pattern.lastIndex = at;
    const match = pattern.exec(text);
    if (!match) throw new Error(`닫히지 않은 문자열: ${text}`);
    at = pattern.lastIndex;
    return unquote(match[0]);
  };
  const bare = (stop) => {
    const start = at;
    while (at < text.length && !stop.test(text[at])) at += 1;
    return text.slice(start, at).trim();
  };
  const value = () => {
    spaces();
    if (text[at] === "'" || text[at] === '"') return quoted();
    if (text[at] === '{' || text[at] === '[') {
      const isMap = text[at] === '{';
      const close = isMap ? '}' : ']';
      const result = isMap ? {} : [];
      at += 1;
      spaces();
      while (text[at] !== close) {
        if (isMap) {
          const key = text[at] === "'" || text[at] === '"' ? quoted() : bare(/:/);
          spaces();
          if (text[at] !== ':') throw new Error(`flow mapping을 읽을 수 없습니다: ${text}`);
          at += 1;
          result[key] = value();
        } else {
          result.push(value());
        }
        spaces();
        if (text[at] === ',') at += 1;
        else if (text[at] !== close) throw new Error(`flow 값을 읽을 수 없습니다: ${text}`);
        spaces();
      }
      at += 1;
      return result;
    }
    return plainScalar(bare(/[,}\]]/));
  };
  const result = value();
  spaces();
  if (at !== text.length) throw new Error(`값 뒤에 남은 내용이 있습니다: ${text}`);
  return result;
};

const scalar = (text) => (/^['"{[]/.test(text) ? parseFlow(text) : plainScalar(text));

export function parseYaml(source) {
  const lines = source.split('\n');
  let at = 0;

  const peek = () => {
    while (at < lines.length && isSkipped(lines[at])) at += 1;
    return at < lines.length ? lines[at] : null;
  };

  const literalBlock = (parentIndent) => {
    const body = [];
    while (at < lines.length && (lines[at].trim() === '' || indentOf(lines[at]) > parentIndent)) {
      body.push(lines[at]);
      at += 1;
    }
    while (body.length && body.at(-1).trim() === '') body.pop();
    const margin = Math.min(...body.filter((line) => line.trim()).map(indentOf));
    return `${body.map((line) => line.slice(margin)).join('\n')}\n`;
  };

  const block = (indent) => {
    const isSequence = /^-(\s|$)/.test(peek().trimStart());
    const result = isSequence ? [] : {};
    for (let line = peek(); line !== null && indentOf(line) === indent; line = peek()) {
      const content = line.trimStart();
      if (isSequence !== /^-(\s|$)/.test(content)) break;
      if (isSequence) {
        const rest = content.slice(1).trimStart();
        if (KEY.test(rest) && !/^[{['"]/.test(rest)) {
          const itemIndent = indent + content.length - rest.length;
          lines[at] = ' '.repeat(itemIndent) + rest;
          result.push(block(itemIndent));
        } else {
          at += 1;
          result.push(scalar(rest));
        }
        continue;
      }
      const match = KEY.exec(content);
      if (!match) throw new Error(`YAML ${at + 1}행을 읽을 수 없습니다: ${content}`);
      const key = unquote(match[1]);
      const rest = match[2]?.trim() ?? '';
      at += 1;
      if (rest === '|') {
        result[key] = literalBlock(indent);
      } else if (rest) {
        result[key] = scalar(rest);
      } else {
        const next = peek();
        const nested = next !== null
          && (indentOf(next) > indent || (indentOf(next) === indent && next.trimStart().startsWith('- ')));
        result[key] = nested ? block(indentOf(next)) : null;
      }
    }
    return result;
  };

  const document = block(0);
  if (peek() !== null) throw new Error(`YAML ${at + 1}행의 들여쓰기를 읽을 수 없습니다.`);
  return document;
}

export const loadOpenApi = () => parseYaml(
  readFileSync(new URL('../../docs/api/openapi.yaml', import.meta.url), 'utf8'),
);

const KEYWORDS = new Set([
  '$ref', 'type', 'nullable', 'enum', 'required', 'properties', 'additionalProperties', 'items', 'allOf',
  'minimum', 'maximum', 'minLength', 'maxLength', 'pattern', 'minItems', 'maxItems', 'minProperties',
  'format', 'description', 'deprecated', 'example', 'default',
]);

const typeMatches = (type, value) => {
  if (type === 'object') return typeof value === 'object' && !Array.isArray(value);
  if (type === 'array') return Array.isArray(value);
  if (type === 'integer') return Number.isInteger(value);
  return typeof value === type;
};

export const resolveRef = (spec, ref) => ref.replace('#/', '').split('/').reduce((node, key) => node[key], spec);

/** 어긋난 곳을 사람이 읽을 수 있는 문자열 목록으로 돌려준다. */
export function schemaErrors(spec, schema, value, path = '$') {
  const unknown = Object.keys(schema).filter((key) => !KEYWORDS.has(key));
  if (unknown.length) throw new Error(`검증하지 않는 schema keyword: ${unknown.join(', ')}`);
  if (schema.$ref) return schemaErrors(spec, resolveRef(spec, schema.$ref), value, path);
  if (value === null) return schema.nullable ? [] : [`${path}: null을 허용하지 않습니다.`];

  const errors = (schema.allOf ?? []).flatMap((part) => schemaErrors(spec, part, value, path));
  if (schema.type && !typeMatches(schema.type, value)) return [...errors, `${path}: ${schema.type}이 아닙니다.`];
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: enum에 없는 값 ${JSON.stringify(value)}`);

  if (Array.isArray(value)) {
    if (value.length < (schema.minItems ?? 0)) errors.push(`${path}: 항목이 적습니다.`);
    if (value.length > (schema.maxItems ?? Infinity)) errors.push(`${path}: 항목이 많습니다.`);
    if (schema.items) {
      errors.push(...value.flatMap((item, index) => schemaErrors(spec, schema.items, item, `${path}[${index}]`)));
    }
  } else if (typeof value === 'object') {
    for (const key of schema.required ?? []) {
      if (!(key in value)) errors.push(`${path}.${key}: 필수 값이 없습니다.`);
    }
    for (const [key, item] of Object.entries(value)) {
      const child = schema.properties?.[key];
      if (child) errors.push(...schemaErrors(spec, child, item, `${path}.${key}`));
      else if (schema.additionalProperties === false) errors.push(`${path}.${key}: 정의되지 않은 필드입니다.`);
    }
    if (Object.keys(value).length < (schema.minProperties ?? 0)) errors.push(`${path}: 필드가 적습니다.`);
  } else if (typeof value === 'string') {
    if (value.length < (schema.minLength ?? 0)) errors.push(`${path}: 문자열이 짧습니다.`);
    if (value.length > (schema.maxLength ?? Infinity)) errors.push(`${path}: 문자열이 깁니다.`);
    if (schema.pattern && !new RegExp(schema.pattern, 's').test(value)) errors.push(`${path}: pattern 불일치`);
    if (schema.format === 'date-time' && !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(value)) {
      errors.push(`${path}: date-time이 아닙니다.`);
    }
    if (schema.format === 'uri' && !URL.canParse(value)) errors.push(`${path}: uri가 아닙니다.`);
  } else if (typeof value === 'number') {
    if (value < (schema.minimum ?? -Infinity)) errors.push(`${path}: 최솟값보다 작습니다.`);
    if (value > (schema.maximum ?? Infinity)) errors.push(`${path}: 최댓값보다 큽니다.`);
  }
  return errors;
}

/** operation이 status에 선언한 응답 schema. 선언이 없으면 null. */
export function responseSchema(spec, method, path, status) {
  let response = spec.paths[`/api/v1${path}`]?.[method.toLowerCase()]?.responses?.[String(status)];
  if (!response) return null;
  if (response.$ref) response = resolveRef(spec, response.$ref);
  return response.content?.['application/json']?.schema ?? null;
}
