import { useId, type ReactNode } from 'react';
import type { QualityGateMetricRes, QualityGateMetricsRes, QualityGateStatus } from '../../services/testRunService';
import { StatusGlyph } from '../common/StatusMark';
import {
  QUALITY_GATE_METRIC_PRESENTATION,
  qualityGatePercentageLabels,
  qualityGatePresentation,
} from './qualityGatePresentation';

type MetricKey = keyof typeof QUALITY_GATE_METRIC_PRESENTATION;
const METRIC_KEYS = Object.keys(QUALITY_GATE_METRIC_PRESENTATION) as MetricKey[];

/**
 * 판정 문장. 서버가 준 passed로 충족·미달을 정하고 value와 threshold를 다시 비교하지 않는다.
 */
export const qualityGateVerdictSentences = (metrics: QualityGateMetricsRes | null) => {
  if (!metrics) return [];
  const sentence = (key: MetricKey) => {
    const metric = metrics[key];
    const { valueLabel, thresholdLabel } = qualityGatePercentageLabels(metric.value, metric.threshold);
    const label = QUALITY_GATE_METRIC_PRESENTATION[key].label;
    return metric.passed
      ? { key, passed: true, text: `${label} ${valueLabel}는 기준 ${thresholdLabel}를 충족했습니다.` }
      : { key, passed: false, text: `${label} ${valueLabel}가 최소 기준 ${thresholdLabel}에 미달했습니다.` };
  };
  // 미달한 지표를 먼저 말한다.
  return METRIC_KEYS.map(sentence).sort((a, b) => Number(a.passed) - Number(b.passed));
};

export interface QualityGateHeadlineProps {
  status: QualityGateStatus | null;
  metrics: QualityGateMetricsRes | null;
  /** 진행 중인 Run은 Gate 대신 진행 상태를 제목으로 쓴다. */
  titleOverride?: string;
  summaryDescription: string;
  attentionDescription?: string | null;
  children?: ReactNode;
}

/** 화면 제목. 서버의 Gate 판정을 결론으로 먼저 보여 준다. */
export const QualityGateHeadline = ({
  status,
  metrics,
  titleOverride,
  summaryDescription,
  attentionDescription,
  children,
}: QualityGateHeadlineProps) => {
  const presentation = qualityGatePresentation(status);
  const sentences = titleOverride ? [] : qualityGateVerdictSentences(metrics);

  return (
    <div className="flex flex-col gap-3.5">
      <h1
        className={`m-0 flex items-center gap-4 text-[34px] font-bold leading-tight tracking-tight sm:text-[52px] ${
          !titleOverride && presentation.emphasize ? 'text-fail' : 'text-ink'
        }`}
      >
        {titleOverride
          ? <StatusGlyph shape="ring" tone="accent" size={18} />
          : <StatusGlyph shape={presentation.shape} tone={presentation.tone} size={18} />}
        {titleOverride ?? presentation.title}
      </h1>
      {sentences.length > 0 && (
        <p className="m-0 max-w-[820px] text-lg leading-relaxed sm:text-xl">
          {sentences.map((sentence) => (
            <span key={sentence.key} className={sentence.passed ? '' : 'font-semibold'}>{sentence.text} </span>
          ))}
        </p>
      )}
      <p className="m-0 max-w-[820px] text-base">{summaryDescription}</p>
      {attentionDescription && <p className="m-0 text-[13px] text-sub">{attentionDescription}</p>}
      {children}
    </div>
  );
};

const MetricBar = ({ metricKey, metric }: { metricKey: MetricKey; metric: QualityGateMetricRes }) => {
  const { valueLabel, thresholdLabel } = qualityGatePercentageLabels(metric.value, metric.threshold);
  const clamp = (value: number) => Math.min(100, Math.max(0, value * 100));
  return (
    <div className="flex flex-col gap-2">
      <dt className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">
          {QUALITY_GATE_METRIC_PRESENTATION[metricKey].label}
          <span className={`ml-1.5 text-[13px] font-medium ${metric.passed ? 'text-pass' : 'text-fail'}`}>
            {metric.passed ? '기준 충족' : '기준 미달'}
          </span>
        </span>
      </dt>
      <dd className="m-0 flex flex-col gap-2">
        <span className="gb-num flex flex-wrap justify-end gap-x-2 text-sm">
          <span className={metric.passed ? 'text-ink' : 'font-medium text-fail'}>현재 {valueLabel}</span>
          <span className="text-sub">최소 기준 {thresholdLabel}</span>
        </span>
        <span aria-hidden="true" className="relative block h-2 rounded-full bg-track">
          <span
            className={`absolute left-0 top-0 h-2 rounded-full ${metric.passed ? 'bg-pass' : 'bg-fail'}`}
            style={{ width: `${clamp(metric.value)}%` }}
          />
          <span className="absolute -top-[5px] h-[18px] w-0.5 bg-ink" style={{ left: `calc(${clamp(metric.threshold)}% - 1px)` }} />
        </span>
      </dd>
    </div>
  );
};

export interface QualityGateCriteriaProps {
  status: QualityGateStatus | null;
  metrics: QualityGateMetricsRes | null;
  missingMetricsDescription?: string;
}

/** Gate 기준 막대. 세로선은 최소 기준이며 충족 여부는 서버 판정 그대로다. */
export const QualityGateCriteria = ({ status, metrics, missingMetricsDescription }: QualityGateCriteriaProps) => {
  const titleId = useId();
  const presentation = qualityGatePresentation(status);
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-1 basis-[400px] flex-col gap-5">
      <h2 id={titleId} className="gb-section-title">Quality Gate 기준</h2>
      {metrics ? (
        <>
          <dl aria-label="Quality Gate 판정 근거" className="m-0 flex flex-col gap-5">
            {METRIC_KEYS.map((key) => <MetricBar key={key} metricKey={key} metric={metrics[key]} />)}
          </dl>
          <p className="m-0 text-xs text-sub">세로선은 최소 기준입니다. 값과 충족 여부는 서버 판정을 그대로 표시하며 이 화면에서 다시 계산하지 않습니다.</p>
        </>
      ) : (
        <p className="m-0 text-sub">{missingMetricsDescription ?? presentation.missingMetricsDescription}</p>
      )}
    </section>
  );
};
