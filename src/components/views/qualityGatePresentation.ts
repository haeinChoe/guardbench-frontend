import type { QualityGateMetricRes, QualityGateMetricsRes, QualityGateStatus } from '../../services/testRunService';
import type { StatusShape, StatusTone } from '../common/StatusMark';

export const QUALITY_GATE_METRIC_PRESENTATION = {
  assertionPassRate: {
    label: '기대 일치율',
    failureReason: '기대 동작과 일치한 결과 비율이 설정한 기준보다 낮습니다.',
  },
  executionSuccessRate: {
    label: '실행 성공률',
    failureReason: '정상 처리된 테스트 비율이 설정한 기준보다 낮습니다.',
  },
  responseReceiptRate: {
    label: '응답 수신률',
    failureReason: '대상 애플리케이션 응답을 받은 비율이 설정한 기준보다 낮습니다.',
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
    missingMetricsDescription: 'Quality Gate 지표가 제공되지 않았습니다.',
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

export const qualityGatePercentageLabels = (value: number | null, threshold: number | null) => {
  if (value === null) {
    return {
      valueLabel: '측정 불가',
      thresholdLabel: threshold === null ? null : `${(threshold * 100).toFixed(2)}%`,
    };
  }
  if (threshold === null) {
    return {
      valueLabel: `${(value * 100).toFixed(2)}%`,
      thresholdLabel: null,
    };
  }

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

export type QualityGateMetricKey = keyof typeof QUALITY_GATE_METRIC_PRESENTATION;
export const QUALITY_GATE_METRIC_KEYS = Object.keys(QUALITY_GATE_METRIC_PRESENTATION) as QualityGateMetricKey[];

export const qualityGateMetricStatusLabel = (metric: QualityGateMetricRes) => {
  if (!metric.gating) return '판정 미반영';
  if (metric.passed === true) return '기준 충족';
  if (metric.passed === false) return '기준 미달';
  return '판정 불가';
};

export const failedQualityGateEntries = (metrics: QualityGateMetricsRes | null) => {
  if (!metrics) return [];
  return QUALITY_GATE_METRIC_KEYS
    .filter((key) => metrics[key].gating && metrics[key].passed === false)
    .map((key) => {
      const metric = metrics[key];
      const { valueLabel, thresholdLabel } = qualityGatePercentageLabels(metric.value, metric.threshold);
      return {
        key,
        ...QUALITY_GATE_METRIC_PRESENTATION[key],
        valueLabel,
        thresholdLabel,
      };
    });
};

export const failedQualityGateReasons = (metrics: QualityGateMetricsRes | null) => (
  failedQualityGateEntries(metrics).map((entry) => entry.failureReason)
);

export const unmeasurableGatingMetricLabels = (metrics: QualityGateMetricsRes | null) => {
  if (!metrics) return [];
  return QUALITY_GATE_METRIC_KEYS
    .filter((key) => metrics[key].gating && metrics[key].value === null)
    .map((key) => QUALITY_GATE_METRIC_PRESENTATION[key].label);
};

/**
 * 판정 문장. 서버가 준 gating·passed로 상태를 정하고 value와 threshold를 다시 비교하지 않는다.
 */
export const qualityGateVerdictSentences = (metrics: QualityGateMetricsRes | null) => {
  if (!metrics) return [];
  const gatingKeys = QUALITY_GATE_METRIC_KEYS.filter((key) => metrics[key].gating);
  const sentence = (key: QualityGateMetricKey) => {
    const metric = metrics[key];
    const { valueLabel, thresholdLabel } = qualityGatePercentageLabels(metric.value, metric.threshold);
    const label = QUALITY_GATE_METRIC_PRESENTATION[key].label;
    if (metric.passed === false) {
      return {
        key,
        passed: false as boolean | null,
        rank: 0,
        text: `${label} ${valueLabel}가 최소 기준 ${thresholdLabel ?? '—'}에 미달했습니다.`,
      };
    }
    if (metric.passed === null) {
      return {
        key,
        passed: null as boolean | null,
        rank: 1,
        text: thresholdLabel
          ? `${label}을 측정할 수 없어 최소 기준 ${thresholdLabel}를 판정하지 못했습니다.`
          : `${label}을 측정할 수 없어 판정하지 못했습니다.`,
      };
    }
    return {
      key,
      passed: true as boolean | null,
      rank: 2,
      text: `${label} ${valueLabel}는 기준 ${thresholdLabel ?? '—'}를 충족했습니다.`,
    };
  };
  // 미달한 지표를 먼저 말하고, 측정 불가·충족 순으로 이어간다.
  return gatingKeys.map(sentence).sort((a, b) => a.rank - b.rank);
};
