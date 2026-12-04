import React from 'react';
import type { ProgressState, ExecutionResultState, QualityGateState, AssertionStatus } from '../../types';
import { StatusMark } from './StatusMark';
import { presentStatus, type PillKind } from './statusPresentation';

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
