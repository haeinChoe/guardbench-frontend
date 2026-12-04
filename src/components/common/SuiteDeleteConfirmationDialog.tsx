import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { LAYER_CLASS } from '../../config/layers';
import type { TestSuite } from '../../types';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { deleteTestSuite } from '../../services/testSuiteService';
import { presentApiError } from '../../services/apiClient';
import { RequestErrorBanner } from './RequestErrorBanner';

interface SuiteDeleteConfirmationDialogProps {
  suite: TestSuite;
  onClose: () => void;
  onDeleted: () => void;
  onNotify: (message: string) => void;
}

export const SuiteDeleteConfirmationDialog: React.FC<SuiteDeleteConfirmationDialogProps> = ({
  suite,
  onClose,
  onDeleted,
  onNotify,
}) => {
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const deleteInFlightRef = useRef(false);
  const dialogRef = useDialogFocus({
    isOpen: true,
    onClose: () => {
      if (!isDeleting) onClose();
    },
    initialFocusRef: cancelButtonRef,
  });

  const handleDelete = async () => {
    if (deleteInFlightRef.current) return;

    deleteInFlightRef.current = true;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const cleanSuiteId = suite.id.replace('suite-', '');
      await deleteTestSuite(cleanSuiteId);
      deleteInFlightRef.current = false;
      setIsDeleting(false);
      onNotify(`테스트 스위트 '${suite.name}'가 삭제되었습니다.`);
      onDeleted();
    } catch (error) {
      deleteInFlightRef.current = false;
      setIsDeleting(false);
      setDeleteError(error);
      const presented = presentApiError(error, `'${suite.name}' 삭제에 실패했습니다.`);
      onNotify(`[스위트 삭제 실패 · ${presented.code}] ${presented.message}`);
    }
  };

  return createPortal(
    <div className={`fixed inset-0 ${LAYER_CLASS.dialog} flex items-center justify-center bg-scrim p-4`}>
      <section
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-suite-title"
        aria-describedby="delete-suite-description"
        tabIndex={-1}
        className="w-full max-w-md rounded-lg border border-line-strong bg-panel p-6"
      >
        <h2 id="delete-suite-title" className="m-0 text-lg font-semibold text-ink">테스트 스위트를 삭제할까요?</h2>
        <p id="delete-suite-description" className="m-0 mt-2 text-sm leading-relaxed text-sub">
          <span className="font-medium text-ink">{suite.name}</span>과 현재 소속된 TestCase가 영구 삭제됩니다. 기존 Run과 Snapshot, 실행·평가 결과는 유지됩니다.
        </p>
        {deleteError !== null && (
          <div className="mt-4">
            <RequestErrorBanner
              error={deleteError}
              fallbackMessage="테스트 스위트를 삭제하지 못했습니다."
              onRetry={handleDelete}
            />
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="h-10 rounded-md border border-line-strong bg-panel px-4 text-sm text-ink hover:bg-select disabled:cursor-not-allowed disabled:text-off"
          >
            취소
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={isDeleting}
            className="inline-flex h-10 items-center gap-1.5 rounded-md bg-fail px-4 text-sm text-on-solid hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isDeleting && <Loader2 size={14} className="animate-spin" />} {isDeleting ? '삭제 중...' : '삭제하기'}
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
};
