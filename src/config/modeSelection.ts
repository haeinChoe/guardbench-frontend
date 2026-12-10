import type { DataMode, RuntimeConfig } from './runtimeConfig';

export const MODE_STORAGE_KEY = 'guardbench.dataMode';
export const MODE_QUERY_PARAM = 'mode';

export interface ModeSelection {
  dataMode: DataMode;
  /** 허용되지 않은 선택이 있어 적용하지 않았다. */
  rejected: boolean;
}

/** 주소의 `?mode=` 값을 읽고 주소에서 지운다. 파라미터가 없으면 null이다. */
function takeRequestedMode(): string | null {
  const url = new URL(window.location.href);
  const requested = url.searchParams.get(MODE_QUERY_PARAM);
  if (requested !== null) {
    url.searchParams.delete(MODE_QUERY_PARAM);
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }
  return requested;
}

function readStoredMode(): string | null {
  try {
    return window.localStorage.getItem(MODE_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** 선택을 저장한다. 저장소를 쓸 수 없으면 false를 돌려준다. */
export function saveStoredMode(mode: DataMode): boolean {
  try {
    window.localStorage.setItem(MODE_STORAGE_KEY, mode);
    return true;
  } catch {
    return false;
  }
}

/** 저장한 선택을 지운다. 저장소를 쓸 수 없으면 false를 돌려준다. */
export function clearStoredMode(): boolean {
  try {
    window.localStorage.removeItem(MODE_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * 이번 화면이 쓸 모드를 `?mode=` → 저장한 선택 → 환경 기본 모드 순으로 정한다.
 * 앱을 렌더링하기 전에 한 번 호출한다.
 *
 * - `?mode=`로 고른 모드는 저장한다. 저장할 수 없으면 기본 모드를 쓴다.
 * - 허용되지 않은 `?mode=`는 그 요청만 무시하고, 저장한 선택이나 기본 모드를 쓴다.
 * - 저장한 선택이 허용되지 않으면 지우고 기본 모드를 쓴다.
 */
export function selectDataMode({ dataMode, allowedModes }: RuntimeConfig): ModeSelection {
  const findAllowed = (value: string | null) => allowedModes.find((mode) => mode === value);

  const requested = takeRequestedMode();
  const requestedChoice = findAllowed(requested);
  if (requestedChoice) {
    return { dataMode: saveStoredMode(requestedChoice) ? requestedChoice : dataMode, rejected: false };
  }

  const stored = readStoredMode();
  const storedChoice = findAllowed(stored);
  const storedRejected = stored !== null && !storedChoice;
  if (storedRejected) clearStoredMode();
  return { dataMode: storedChoice ?? dataMode, rejected: requested !== null || storedRejected };
}
