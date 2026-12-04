import React from 'react';
import type { ProgressState, ExecutionResultState, QualityGateState, AssertionStatus } from '../../types';
import { progressStatusLabel } from './statusLabels';
import { StatusMark, type StatusShape, type StatusTone } from './StatusMark';

export type PillKind = 'progress' | 'execution' | 'gate' | 'assertion' | 'generic';

export interface StatusPresentation {
  label: string;
  shape: StatusShape;
  tone: StatusTone;
  /** 확인이 필요한 결과라 글자도 상태 색으로 강조한다. */
  emphasize: boolean;
}

/**
 * 상태 축(진행, 실행 결과, Quality Gate, assertion)별로 낱말과 모양을 정한다.
 * 서로 다른 축을 하나의 성공·실패로 합치지 않는다.
 */
export const presentStatus = (kind: PillKind, status: string): StatusPresentation => {
  if (kind === 'assertion') {
    if (status === 'PASS') return { label: 'PASS', shape: 'dot', tone: 'pass', emphasize: false };
    if (status === 'FAIL') return { label: 'FAIL', shape: 'square', tone: 'fail', emphasize: true };
    return { label: '생성 안 됨', shape: 'none', tone: 'neutral', emphasize: false };
  }

  if (kind === 'progress' || status === 'QUEUED' || status === 'PREPARING' || status === 'RUNNING' || status === 'FINISHED') {
    const label = progressStatusLabel(status);
    if (status === 'QUEUED') return { label, shape: 'ring-dashed', tone: 'neutral', emphasize: false };
    if (status === 'PREPARING' || status === 'RUNNING') return { label, shape: 'ring', tone: 'accent', emphasize: false };
    if (status === 'FINISHED') return { label, shape: 'dot', tone: 'neutral', emphasize: false };
    return { label, shape: 'none', tone: 'neutral', emphasize: false };
  }

  if (kind === 'execution' || status === 'COMPLETED' || status === 'INCOMPLETE' || status === 'ERROR') {
    if (status === 'COMPLETED') return { label: '정상 완료', shape: 'dot', tone: 'pass', emphasize: false };
    if (status === 'INCOMPLETE') return { label: '부분 완료', shape: 'square-outline', tone: 'warn', emphasize: false };
    if (status === 'ERROR') return { label: '실행 오류', shape: 'square', tone: 'fail', emphasize: true };
    return { label: status, shape: 'none', tone: 'neutral', emphasize: false };
  }

  if (kind === 'gate' || status === 'NOT_EVALUATED_BEFORE_FINISH' || status === 'PASS' || status === 'FAIL' || status === 'NOT_EVALUATED') {
    if (status === 'NOT_EVALUATED_BEFORE_FINISH') return { label: '평가 전', shape: 'ring-dashed', tone: 'neutral', emphasize: false };
    if (status === 'PASS') return { label: 'Gate 통과', shape: 'dot', tone: 'pass', emphasize: false };
    if (status === 'FAIL') return { label: 'Gate 실패', shape: 'square', tone: 'fail', emphasize: true };
    if (status === 'NOT_EVALUATED') return { label: '평가 불가', shape: 'square-outline', tone: 'neutral', emphasize: false };
    return { label: status, shape: 'none', tone: 'neutral', emphasize: false };
  }

  return { label: status, shape: 'none', tone: 'neutral', emphasize: false };
};

interface StatusPillProps {
  kind?: PillKind;
  status: ProgressState | ExecutionResultState | QualityGateState | AssertionStatus | string | null;
  className?: string;
}

export const StatusPill: React.FC<StatusPillProps> = ({ kind = 'generic', status, className = '' }) => {
  if (!status) return null;
  const presented = presentStatus(kind, String(status));
  if (kind === 'assertion' && presented.shape === 'none') {
    return <span className={`text-sub ${className}`}>— {presented.label}</span>;
  }
  return (
    <StatusMark
      shape={presented.shape}
      tone={presented.tone}
      label={presented.label}
      emphasize={presented.emphasize}
      className={className}
    />
  );
};
