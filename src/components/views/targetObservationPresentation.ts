import type {
  ExecutionErrorDetailRes,
  TargetObservationRes,
  TargetResponseTimeStatsRes,
} from '../../services/testRunService';

export const TARGET_PROVIDER_TIMEOUT_LABEL = '측정 한도 안에 응답이 끝나지 않음';

export const isTargetProviderTimeout = (error: ExecutionErrorDetailRes | null | undefined): boolean => (
  error?.stage === 'APPLICATION_TARGET' && error.code === 'PROVIDER_TIMEOUT'
);

export const formatObservationMs = (ms: number | null): string => (
  ms === null ? '—' : `${ms.toLocaleString('ko-KR')}ms`
);

export const formatObservationBytes = (bytes: number | null): string => (
  bytes === null ? '—' : `${bytes.toLocaleString('ko-KR')} B`
);

export const formatObservationAttemptCount = (count: number | null): string => (
  count === null ? '—' : `${count.toLocaleString('ko-KR')}회`
);

export const formatObservationHttpStatus = (observation: TargetObservationRes): string => {
  if (observation.httpStatus !== null) return `HTTP ${observation.httpStatus}`;
  return observation.attemptCount === null ? '—' : '헤더 미수신';
};

export const formatObservationHttpStatusCode = (observation: TargetObservationRes): string => {
  if (observation.httpStatus !== null) return String(observation.httpStatus);
  return observation.attemptCount === null ? '—' : '헤더 미수신';
};

export const observationNullReason = (observation: TargetObservationRes): string | null => {
  if (observation.attemptCount === null) {
    return '실행을 시작하지 않아 Target 응답 관측 값이 없습니다.';
  }
  if (observation.httpStatus === null) {
    return '응답 헤더를 받지 못해 상태 코드와 응답 시간이 기록되지 않았습니다.';
  }
  if (observation.totalResponseMs === null || observation.responseBytes === null) {
    return '응답 본문을 끝까지 받지 못했거나 크기 한도를 초과해 전체 응답 시간과 본문 크기가 기록되지 않았습니다.';
  }
  return null;
};

export const observationStatsItems = (stats: TargetResponseTimeStatsRes) => [
  { key: 'p50Ms', label: 'p50', valueText: formatObservationMs(stats.p50Ms) },
  { key: 'p95Ms', label: 'p95', valueText: formatObservationMs(stats.p95Ms) },
  { key: 'p99Ms', label: 'p99', valueText: formatObservationMs(stats.p99Ms) },
  { key: 'maxMs', label: '최대', valueText: formatObservationMs(stats.maxMs) },
] as const;

export const formatObservationReceiptRate = (
  rate: number | null | undefined,
  hasQualityGate: boolean,
): string => {
  if (!hasQualityGate) return '집계 전';
  if (rate === null || rate === undefined) return '측정 불가';
  return `${(rate * 100).toFixed(2)}%`;
};
