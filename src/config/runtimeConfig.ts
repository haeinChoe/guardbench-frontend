export type DataMode = 'api' | 'demo';

export interface RuntimeConfig {
  dataMode: DataMode;
  apiBaseUrl: string;
  environment: string;
}

export const RUNTIME_CONFIG_PATH = '/config.json';

export class RuntimeConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RuntimeConfigError';
  }
}

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

/** 계약에 있는 세 키만 읽는다. 모르는 키는 무시하고, 틀린 값을 기본값으로 바꾸지 않는다. */
export function parseRuntimeConfig(value: unknown): RuntimeConfig {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new RuntimeConfigError(`${RUNTIME_CONFIG_PATH}의 최상위 값은 JSON 객체여야 합니다.`);
  }

  const { dataMode, apiBaseUrl, environment } = value as Record<string, unknown>;
  if (dataMode !== 'api' && dataMode !== 'demo') {
    throw new RuntimeConfigError(`${RUNTIME_CONFIG_PATH}의 dataMode는 "api" 또는 "demo"여야 합니다.`);
  }
  if (!isNonEmptyString(apiBaseUrl)) {
    throw new RuntimeConfigError(`${RUNTIME_CONFIG_PATH}의 apiBaseUrl은 비어 있지 않은 문자열이어야 합니다.`);
  }
  if (!isNonEmptyString(environment)) {
    throw new RuntimeConfigError(`${RUNTIME_CONFIG_PATH}의 environment는 비어 있지 않은 문자열이어야 합니다.`);
  }

  return { dataMode, apiBaseUrl, environment };
}

export async function fetchRuntimeConfig(): Promise<RuntimeConfig> {
  let response: Response;
  try {
    // Accept를 JSON으로 좁혀, 개발 서버가 없는 파일 대신 index.html을 돌려주지 않게 한다.
    response = await fetch(RUNTIME_CONFIG_PATH, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new RuntimeConfigError(`네트워크 오류로 ${RUNTIME_CONFIG_PATH}을 가져오지 못했습니다.`);
  }

  if (!response.ok) {
    throw new RuntimeConfigError(
      response.status === 404
        ? `${RUNTIME_CONFIG_PATH} 파일이 없습니다. (HTTP 404)`
        : `${RUNTIME_CONFIG_PATH} 요청이 실패했습니다. (HTTP ${response.status})`,
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new RuntimeConfigError(`${RUNTIME_CONFIG_PATH}을 JSON으로 해석할 수 없습니다.`);
  }

  return parseRuntimeConfig(body);
}

let currentConfig: RuntimeConfig | null = null;

/** 앱을 렌더링하기 전에 한 번 호출한다. */
export function setRuntimeConfig(config: RuntimeConfig): void {
  currentConfig = config;
}

export function getRuntimeConfig(): RuntimeConfig {
  if (!currentConfig) {
    throw new RuntimeConfigError('실행 설정을 읽기 전에 사용했습니다.');
  }
  return currentConfig;
}
