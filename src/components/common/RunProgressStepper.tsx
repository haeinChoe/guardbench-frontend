import type { TestRunStatus } from '../../services/testRunService';
import { formatFullDateTime } from './dateTime';

interface RunProgressStepperProps {
  status: TestRunStatus;
  processedCount: number;
  totalCount: number;
  percent: number;
  updatedAt?: string;
}

const STEPS: Array<{ status: TestRunStatus; label: string }> = [
  { status: 'QUEUED', label: '대기' },
  { status: 'PREPARING', label: '준비' },
  { status: 'RUNNING', label: '실행 중' },
  { status: 'FINISHED', label: '완료' },
];

/** 진행 중인 Run의 단계와 처리한 케이스 수. 서버가 준 percent를 그대로 쓴다. */
export function RunProgressStepper({
  status,
  processedCount,
  totalCount,
  percent,
  updatedAt,
}: RunProgressStepperProps) {
  const currentIndex = STEPS.findIndex((step) => step.status === status);
  const clampedPercent = Math.max(0, Math.min(100, percent));

  return (
    <section aria-label="테스트 진행 상황" className="flex flex-col gap-3">
      <ol className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 text-[13px]">
        {STEPS.map((step, index) => {
          const done = index < currentIndex;
          const current = index === currentIndex;
          return (
            <li
              key={step.status}
              aria-current={current ? 'step' : undefined}
              className={`flex items-center gap-2 ${current ? 'font-semibold text-ink' : done ? 'text-ink' : 'text-sub'}`}
            >
              <span
                aria-hidden="true"
                className={`box-border inline-block h-2 w-2 rounded-full ${
                  done ? 'bg-ink' : current ? 'border-[1.5px] border-accent' : 'border-[1.5px] border-dashed border-sub'
                }`}
              />
              {step.label}
            </li>
          );
        })}
      </ol>
      <div
        className="h-2 overflow-hidden rounded-full bg-track"
        role="progressbar"
        aria-label="TestRun 진행률"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clampedPercent}
      >
        <div className="h-full bg-accent transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${clampedPercent}%` }} />
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-xs text-sub">
        <span>
          <span className="gb-num text-ink">{processedCount} / {totalCount}</span> TestCase 처리 · <span className="gb-num">{clampedPercent.toFixed(0)}%</span>
        </span>
        <span>마지막 갱신 <span className="gb-num">{updatedAt ? formatFullDateTime(updatedAt) : '확인 중'}</span></span>
      </div>
    </section>
  );
}
