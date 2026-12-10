import React from 'react';
import type { DataMode } from '../../config/runtimeConfig';
import { DATA_MODE_LABEL } from './dataModeLabels';

interface DataModeNoticesProps {
  activeMode: DataMode;
  defaultMode: DataMode;
  /** 허용되지 않은 선택이 있어 적용하지 않았다. */
  selectionRejected: boolean;
  /** 저장소를 쓸 수 없어 전환하지 못했다. */
  switchFailed: boolean;
  onUseDefault: () => void;
}

const noticeClass = 'mb-5 rounded-md border border-line-strong bg-panel px-4 py-3 text-sm text-ink';

export const DataModeNotices: React.FC<DataModeNoticesProps> = ({
  activeMode,
  defaultMode,
  selectionRejected,
  switchFailed,
  onUseDefault,
}) => (
  <>
    {selectionRejected && (
      <p className={noticeClass}>
        선택한 데이터 모드는 이 환경에서 쓸 수 없어{' '}
        {activeMode === defaultMode
          ? `기본 모드(${DATA_MODE_LABEL[defaultMode]})`
          : `저장해 둔 ${DATA_MODE_LABEL[activeMode]} 모드`}
        로 시작했습니다.
      </p>
    )}
    {switchFailed && (
      <p role="alert" className={noticeClass}>
        브라우저 저장소를 쓸 수 없어 데이터 모드를 바꾸지 못했습니다.
      </p>
    )}
    {activeMode !== defaultMode && (
      <div className={`${noticeClass} flex flex-wrap items-center justify-between gap-3`}>
        <p className="m-0">
          기본 모드({DATA_MODE_LABEL[defaultMode]})가 아닌 {DATA_MODE_LABEL[activeMode]} 모드를 선택한 상태입니다.
        </p>
        <button
          type="button"
          onClick={onUseDefault}
          className="h-8 rounded-md border border-line-strong bg-panel px-3 text-sm font-medium text-ink hover:bg-select"
        >
          기본 모드로
        </button>
      </div>
    )}
  </>
);
