import type {
  CreateTestRunPayload,
  QualityGateMetricPolicyReq,
  QualityGatePolicyReq,
} from '../../services/testRunService';

export type QualityGatePolicyMetricKey = keyof QualityGatePolicyReq;

export type QualityGatePolicyField =
  | 'gating'
  | 'assertionThreshold'
  | 'executionThreshold'
  | 'responseReceiptThreshold';

export interface QualityGateMetricDraft {
  gating: boolean;
  thresholdPercent: string;
}

export type QualityGatePolicyDraft = Record<QualityGatePolicyMetricKey, QualityGateMetricDraft>;

export const QUALITY_GATE_POLICY_METRICS: ReadonlyArray<{
  key: QualityGatePolicyMetricKey;
  label: string;
  field: Exclude<QualityGatePolicyField, 'gating'>;
  defaultGating: boolean;
  placeholderWhenGating: string;
}> = [
  {
    key: 'assertionPassRate',
    label: '기대 일치율',
    field: 'assertionThreshold',
    defaultGating: true,
    placeholderWhenGating: '서버 기본값 95%',
  },
  {
    key: 'executionSuccessRate',
    label: '실행 성공률',
    field: 'executionThreshold',
    defaultGating: true,
    placeholderWhenGating: '서버 기본값 95%',
  },
  {
    key: 'responseReceiptRate',
    label: '응답 수신률',
    field: 'responseReceiptThreshold',
    defaultGating: false,
    placeholderWhenGating: '비우면 서버 기본값',
  },
];

export const DEFAULT_QUALITY_GATE_POLICY_DRAFT: QualityGatePolicyDraft = {
  assertionPassRate: { gating: true, thresholdPercent: '' },
  executionSuccessRate: { gating: true, thresholdPercent: '' },
  responseReceiptRate: { gating: false, thresholdPercent: '' },
};

export const QUALITY_GATE_PERCENT_MIN = 0;
export const QUALITY_GATE_PERCENT_MAX = 100;

export type QualityGatePolicyParseResult =
  | { ok: true; policy: QualityGatePolicyReq | null }
  | { ok: false; field: QualityGatePolicyField; message: string };

export const parseQualityGatePercent = (value: string) => {
  const normalized = value.trim();
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed)
    && parsed >= QUALITY_GATE_PERCENT_MIN
    && parsed <= QUALITY_GATE_PERCENT_MAX
    ? parsed
    : null;
};

export const isDefaultQualityGatePolicyDraft = (draft: QualityGatePolicyDraft): boolean => (
  QUALITY_GATE_POLICY_METRICS.every(({ key, defaultGating }) => {
    const entry = draft[key];
    if (entry.gating !== defaultGating) return false;
    return !entry.gating || entry.thresholdPercent.trim() === '';
  })
);

export const parseQualityGatePolicy = (
  draft: QualityGatePolicyDraft,
): QualityGatePolicyParseResult => {
  if (isDefaultQualityGatePolicyDraft(draft)) {
    return { ok: true, policy: null };
  }

  const gatingCount = QUALITY_GATE_POLICY_METRICS.filter(({ key }) => draft[key].gating).length;
  if (gatingCount === 0) {
    return {
      ok: false,
      field: 'gating',
      message: '최소 1개 이상의 지표를 판정에 반영해야 합니다.',
    };
  }

  const resolved = new Map<QualityGatePolicyMetricKey, QualityGateMetricPolicyReq>();
  for (const { key, label, field } of QUALITY_GATE_POLICY_METRICS) {
    const metricDraft = draft[key];
    if (!metricDraft.gating) {
      resolved.set(key, { gating: false });
      continue;
    }

    const raw = metricDraft.thresholdPercent.trim();
    if (!raw) {
      resolved.set(key, { gating: true });
      continue;
    }

    const percent = parseQualityGatePercent(raw);
    if (percent === null) {
      return {
        ok: false,
        field,
        message: `${label} 기준은 0% 이상 100% 이하의 숫자로 입력해 주세요.`,
      };
    }

    resolved.set(key, { gating: true, threshold: percent / 100 });
  }

  const assertionPassRate = resolved.get('assertionPassRate');
  const executionSuccessRate = resolved.get('executionSuccessRate');
  const responseReceiptRate = resolved.get('responseReceiptRate');
  if (!assertionPassRate || !executionSuccessRate || !responseReceiptRate) {
    throw new Error('Quality Gate 정책 지표 해석에 실패했습니다.');
  }

  return {
    ok: true,
    policy: {
      assertionPassRate,
      executionSuccessRate,
      responseReceiptRate,
    },
  };
};

export const qualityGatePolicySummary = (
  draft: QualityGatePolicyDraft,
  showValidationError: boolean,
) => {
  if (isDefaultQualityGatePolicyDraft(draft)) return '서버 기본 기준';

  const parsed = parseQualityGatePolicy(draft);
  if (!parsed.ok) return showValidationError ? '입력 확인 필요' : '기준 입력 중';

  return QUALITY_GATE_POLICY_METRICS
    .map(({ key, label }) => {
      const metricDraft = draft[key];
      if (!metricDraft.gating) return `${label} 미반영`;
      const raw = metricDraft.thresholdPercent.trim();
      return raw ? `${label} ${Number(raw)}%` : `${label} 서버 기본값`;
    })
    .join(' · ');
};

export const buildCreateTestRunPayload = ({
  testSuiteId,
  endpoint,
  model,
  revision,
  qualityGatePolicy,
}: {
  testSuiteId: number;
  endpoint: string;
  model: string;
  revision: string;
  qualityGatePolicy: QualityGatePolicyReq | null;
}): CreateTestRunPayload => ({
  testSuiteId,
  target: {
    type: 'HTTP_ENDPOINT',
    identifier: endpoint,
    ...(revision ? { revision } : {}),
    model,
  },
  ...(qualityGatePolicy ? { qualityGatePolicy } : {}),
});

export const createTestRunPayloadFingerprint = (payload: CreateTestRunPayload) => JSON.stringify(payload);
