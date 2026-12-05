import { ArrowLeft } from 'lucide-react';
import type { RegressionDetailState } from '../../hooks/useRegressionComparison';
import { RegressionComparisonSection } from './RegressionComparisonSection';

interface RegressionDetailViewProps {
  regression: RegressionDetailState;
  onBack: () => void;
}

export function RegressionDetailView({ regression, onBack }: RegressionDetailViewProps) {
  return (
    <div className="flex flex-col gap-8 animate-rise">
      <div className="flex flex-col gap-3">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-[13px] text-sub hover:text-ink"
          >
            <ArrowLeft size={14} aria-hidden="true" /> 결과 상세로 돌아가기
          </button>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-3 text-[13px] text-sub">
          <h1 className="m-0 text-[13px] font-normal text-sub">Regression 상세</h1>
          <span>현재 Run <span className="gb-num text-ink">#{regression.runId}</span></span>
        </div>
      </div>

      <RegressionComparisonSection regression={regression} />
    </div>
  );
}
