import React from 'react';
import { presentApiError } from '../../services/apiClient';
import { StatusGlyph } from './StatusMark';

interface RequestErrorBannerProps {
  error: unknown;
  fallbackMessage: string;
  helpMessage?: string;
  messageOverride?: string;
  onRetry?: () => void;
  stale?: boolean;
}

/**
 * 지속 오류 영역. 서버가 공개한 message, code, field errors만 보여 준다.
 * stale이면 이전 data를 유지하고 있다는 경고로 표시한다.
 */
export const RequestErrorBanner: React.FC<RequestErrorBannerProps> = ({
  error,
  fallbackMessage,
  helpMessage,
  messageOverride,
  onRetry,
  stale = false,
}) => {
  const presented = presentApiError(error, fallbackMessage);
  const message = messageOverride ?? presented.message;

  return (
    <div
      className={`flex flex-col gap-3 rounded-md px-4 py-3 text-sm text-ink sm:flex-row sm:items-start sm:justify-between ${
        stale ? 'bg-warn-soft' : 'bg-fail-soft'
      }`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <StatusGlyph
          shape={stale ? 'square-outline' : 'square'}
          tone={stale ? 'warn' : 'fail'}
          size={9}
          className="mt-[7px]"
        />
        <div className="min-w-0">
          <p className={`font-semibold ${stale ? 'text-ink' : 'text-fail'}`}>
            {stale ? '최신 데이터를 불러오지 못해 이전 데이터를 표시합니다.' : message}
          </p>
          {stale && <p className="mt-0.5">{message}</p>}
          <p className="mt-1 text-xs text-sub">오류 코드: <span className="font-mono">{presented.code}</span></p>
          {helpMessage && <p className="mt-2 leading-relaxed">{helpMessage}</p>}
          {presented.fieldErrors.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-4">
              {presented.fieldErrors.map((fieldError) => (
                <li key={`${fieldError.field}-${fieldError.message}`}>
                  <span className="gb-num">{fieldError.field}</span>: {fieldError.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-line-strong bg-panel px-3 text-sm text-ink hover:bg-select"
        >
          다시 시도
        </button>
      )}
    </div>
  );
};
