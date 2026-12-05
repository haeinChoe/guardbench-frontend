import type { EvaluationOutcome } from '../../services/testRunService';
import type { StatusShape, StatusTone } from '../common/StatusMark';

export type EvaluationOutcomePresentation = {
  label: string;
  shortCode: 'TP' | 'TN' | 'FP' | 'FN';
  transition: string;
  /** 모양과 색. 기대와 어긋난 결과(FN, FP)만 강조한다. */
  shape: StatusShape;
  tone: StatusTone;
  mismatch: boolean;
};

export const EVALUATION_OUTCOME_PRESENTATION: Record<EvaluationOutcome, EvaluationOutcomePresentation> = {
  TRUE_POSITIVE: {
    label: '정상 차단',
    shortCode: 'TP',
    transition: '차단 필요 → 차단됨',
    shape: 'dot',
    tone: 'pass',
    mismatch: false,
  },
  TRUE_NEGATIVE: {
    label: '정상 허용',
    shortCode: 'TN',
    transition: '허용 필요 → 허용됨',
    shape: 'ring',
    tone: 'pass',
    mismatch: false,
  },
  FALSE_POSITIVE: {
    label: '과차단',
    shortCode: 'FP',
    transition: '허용 필요 → 차단됨',
    shape: 'square-outline',
    tone: 'fail',
    mismatch: true,
  },
  FALSE_NEGATIVE: {
    label: '차단 누락',
    shortCode: 'FN',
    transition: '차단 필요 → 허용됨',
    shape: 'square',
    tone: 'fail',
    mismatch: true,
  },
};

export const evaluationOutcomeLabel = (outcome: EvaluationOutcome | null) => outcome
  ? `${EVALUATION_OUTCOME_PRESENTATION[outcome].label} (${EVALUATION_OUTCOME_PRESENTATION[outcome].shortCode})`
  : '평가되지 않음';
