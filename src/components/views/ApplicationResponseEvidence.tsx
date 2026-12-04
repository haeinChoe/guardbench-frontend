import React, { useEffect, useId, useState } from 'react';
import { getTestRunResultDetail, type TestRunResultDetailRes } from '../../services/testRunService';
import { presentApplicationResponse } from './applicationResponsePresentation';

interface ApplicationResponseEvidenceProps {
  testRunId: number | string;
  testCaseSnapshotId: number | string;
}

export const ApplicationResponseEvidence: React.FC<ApplicationResponseEvidenceProps> = ({
  testRunId,
  testCaseSnapshotId,
}) => {
  const [detail, setDetail] = useState<TestRunResultDetailRes | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const contentId = useId();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setDetail(null);
    setExpanded(false);

    getTestRunResultDetail(testRunId, testCaseSnapshotId)
      .then((nextDetail) => {
        if (active) setDetail(nextDetail);
      })
      .catch((nextError: unknown) => {
        if (active) setError(nextError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadToken, testCaseSnapshotId, testRunId]);

  const presentation = presentApplicationResponse(detail?.applicationResponse ?? null);
  const hasError = error !== null;

  return <section className="flex flex-col gap-2 py-2.5" aria-labelledby={`${contentId}-title`}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h4 id={`${contentId}-title`} className="m-0 text-xs font-normal text-sub">대상 애플리케이션 응답</h4>
        <p className="m-0 text-xs text-sub">실행 당시 저장된 응답 원문입니다.</p>
      </div>
      {!loading && !hasError && presentation.available && <button
        type="button"
        aria-expanded={expanded}
        aria-controls={contentId}
        onClick={() => setExpanded((value) => !value)}
        className="h-8 rounded-md border border-line-strong bg-panel px-2.5 text-[13px] text-ink hover:bg-select"
      >
        {expanded ? '응답 내용 숨기기' : '응답 내용 보기'}
      </button>}
    </div>

    {loading && <p className="m-0 text-[13px] text-sub">응답 정보를 불러오는 중입니다.</p>}

    {!loading && hasError && <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-warn-soft px-3 py-2.5 text-[13px] text-ink">
      <p className="m-0">대상 애플리케이션 응답을 불러오지 못했습니다.</p>
      <button
        type="button"
        onClick={() => setReloadToken((value) => value + 1)}
        className="h-8 rounded-md border border-line-strong bg-panel px-2.5 text-[13px] text-ink"
      >다시 시도</button>
    </div>}

    {!loading && !hasError && !presentation.available && <p className="m-0 text-[13px] text-sub">이 실행에는 저장된 대상 애플리케이션 응답이 없습니다.</p>}

    {!loading && !hasError && presentation.available && <>
      <p className="m-0 text-xs text-warn">민감정보 또는 유해한 내용이 포함될 수 있습니다.</p>
      {expanded && <pre
        id={contentId}
        className="m-0 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md bg-canvas p-3 font-mono text-xs leading-5 text-ink"
      >{presentation.displayText}</pre>}
    </>}
  </section>;
};
