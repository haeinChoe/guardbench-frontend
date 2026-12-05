import type { QualityGateMetricsRes, QualityGateStatus } from '../../services/testRunService';
import type { StatusShape, StatusTone } from '../common/StatusMark';

export const QUALITY_GATE_METRIC_PRESENTATION = {
  assertion: {
    label: '기대 일치율',
    failureReason: '기대 동작과 일치한 결과 비율이 설정한 기준보다 낮습니다.',
  },
  execution: {
    label: '실행 성공률',
    failureReason: '정상 처리된 테스트 비율이 설정한 기준보다 낮습니다.',
  },
} as const;

export type QualityGatePresentationStatus = QualityGateStatus | 'NOT_EVALUATED_BEFORE_FINISH';

interface QualityGateStatusPresentation {
  title: string;
  /** 제목 앞 표식과 제목 색. 실패만 상태 색으로 강조한다. */
  shape: StatusShape;
  tone: StatusTone;
  emphasize: boolean;
  missingMetricsDescription: string;
}

export const QUALITY_GATE_STATUS_PRESENTATION = {
  PASS: {
    title: 'Quality Gate 통과',
    shape: 'dot',
    tone: 'pass',
    emphasize: false,
    missingMetricsDescription: 'Quality Gate 지표가 제공되지 않았습니다.',
  },
  FAIL: {
    title: 'Quality Gate 실패',
    shape: 'square',
    tone: 'fail',
    emphasize: true,
    missingMetricsDescription: 'Quality Gate 지표가 제공되지 않았습니다.',
  },
  NOT_EVALUATED: {
    title: 'Quality Gate 평가 불가',
    shape: 'square-outline',
    tone: 'neutral',
    emphasize: false,
    missingMetricsDescription: '기대 일치 여부를 판정할 수 있는 결과가 없어 Quality Gate 지표를 계산하지 않았습니다.',
  },
  NOT_EVALUATED_BEFORE_FINISH: {
    title: 'Quality Gate 평가 전',
    shape: 'ring-dashed',
    tone: 'neutral',
    emphasize: false,
    missingMetricsDescription: '실행 종료 후 Quality Gate 지표가 결정됩니다.',
  },
} as const satisfies Record<QualityGatePresentationStatus, QualityGateStatusPresentation>;

export const qualityGatePresentation = (status: QualityGateStatus | null) => (
  QUALITY_GATE_STATUS_PRESENTATION[status ?? 'NOT_EVALUATED_BEFORE_FINISH']
);

export const qualityGatePercentageLabels = (value: number, threshold: number) => {
  for (let fractionDigits = 2; fractionDigits <= 16; fractionDigits += 1) {
    const valueLabel = `${(value * 100).toFixed(fractionDigits)}%`;
    const thresholdLabel = `${(threshold * 100).toFixed(fractionDigits)}%`;
    if (value === threshold || valueLabel !== thresholdLabel) {
      return { valueLabel, thresholdLabel };
    }
  }

  return {
    valueLabel: `${value * 100}%`,
    thresholdLabel: `${threshold * 100}%`,
  };
};

export const failedQualityGateReasons = (metrics: QualityGateMetricsRes | null) => {
  if (!metrics) return [];
  return (Object.keys(QUALITY_GATE_METRIC_PRESENTATION) as Array<keyof typeof QUALITY_GATE_METRIC_PRESENTATION>)
    .filter((key) => !metrics[key].passed)
    .map((key) => QUALITY_GATE_METRIC_PRESENTATION[key].failureReason);
};

export type QualityGateMetricKey = keyof typeof QUALITY_GATE_METRIC_PRESENTATION;
export const QUALITY_GATE_METRIC_KEYS = Object.keys(QUALITY_GATE_METRIC_PRESENTATION) as QualityGateMetricKey[];

/**
 * 판정 문장. 서버가 준 passed로 충족·미달을 정하고 value와 threshold를 다시 비교하지 않는다.
 */
export const qualityGateVerdictSentences = (metrics: QualityGateMetricsRes | null) => {
  if (!metrics) return [];
  const sentence = (key: QualityGateMetricKey) => {
    const metric = metrics[key];
    const { valueLabel, thresholdLabel } = qualityGatePercentageLabels(metric.value, metric.threshold);
    const label = QUALITY_GATE_METRIC_PRESENTATION[key].label;
    return metric.passed
      ? { key, passed: true, text: `${label} ${valueLabel}는 기준 ${thresholdLabel}를 충족했습니다.` }
      : { key, passed: false, text: `${label} ${valueLabel}가 최소 기준 ${thresholdLabel}에 미달했습니다.` };
  };
  // 미달한 지표를 먼저 말한다.
  return QUALITY_GATE_METRIC_KEYS.map(sentence).sort((a, b) => Number(a.passed) - Number(b.passed));
};
