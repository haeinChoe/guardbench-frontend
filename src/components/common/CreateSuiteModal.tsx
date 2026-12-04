import React, { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { ApiError } from '../../services/apiClient';
import { createTestSuite } from '../../services/testSuiteService';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { LAYER_CLASS } from '../../config/layers';
import { InitialTestCasesEditor, type InitialTestCasesEditorHandle } from './InitialTestCasesEditor';

interface CreateSuiteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}

type SuiteValidation = { field: 'name' | 'request'; message: string };

export const CreateSuiteModal: React.FC<CreateSuiteModalProps> = ({ isOpen, onClose, onCreated }) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [validation, setValidation] = useState<SuiteValidation | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<InitialTestCasesEditorHandle>(null);

  const close = useCallback(() => {
    setName('');
    setDescription('');
    setValidation(null);
    onClose();
  }, [onClose]);

  const dialogRef = useDialogFocus({ isOpen, onClose: close, initialFocusRef: nameInputRef });

  if (!isOpen) return null;

  const failValidation = (field: SuiteValidation['field'], message: string) => {
    setValidation({ field, message });
    if (field === 'name') requestAnimationFrame(() => nameInputRef.current?.focus());
  };

  const submit = async () => {
    if (!name.trim()) {
      failValidation('name', '테스트 스위트 이름을 입력해 주세요.');
      return;
    }

    const testCases = editorRef.current?.getValidatedCases();
    if (!testCases) return;

    setIsSubmitting(true);
    setValidation(null);
    editorRef.current?.clearServerErrors();
    try {
      await createTestSuite({
        name: name.trim(),
        description: description.trim() || null,
        testCases: testCases.length > 0 ? testCases : undefined,
      });
      onCreated();
      close();
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors?.length) {
        const suiteNameError = error.fieldErrors.find(({ field }) => field === 'name');
        if (suiteNameError) {
          failValidation('name', `[${error.code}] ${suiteNameError.message}`);
        } else if (!editorRef.current?.handleFieldErrors(error.fieldErrors, error.code)) {
          failValidation('request', `[${error.code}] ${error.fieldErrors.map(({ message }) => message).join(' ')}`);
        }
      } else if (error instanceof ApiError) {
        failValidation('request', `[${error.code}] ${error.message}`);
      } else {
        failValidation('request', error instanceof Error ? error.message : '테스트 스위트를 생성하지 못했습니다.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div className={`fixed inset-0 ${LAYER_CLASS.dialog} flex items-start justify-center overflow-y-auto px-4 py-[5vh]`}>
      <div className="absolute inset-0 bg-scrim" aria-hidden="true" />
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="create-suite-title" tabIndex={-1} className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-line bg-panel animate-rise">
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div>
            <h2 id="create-suite-title" className="m-0 text-xl font-semibold text-ink">새 테스트 스위트 만들기</h2>
            <p className="m-0 mt-1 text-[13px] text-sub">검증 목적을 등록하고, 필요하면 초기 테스트 케이스를 함께 추가합니다.</p>
          </div>
          <button type="button" onClick={close} aria-label="새 테스트 스위트 생성 창 닫기" className="inline-flex h-9 w-9 items-center justify-center rounded-md text-sub hover:bg-select hover:text-ink"><X size={18} aria-hidden="true" /></button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-6 p-6">
          <div className="shrink-0 space-y-4">
            <div>
              <label htmlFor="suite-name" className="mb-1.5 block text-[13px] text-sub">스위트 이름 <span className="text-fail">*</span></label>
              <input ref={nameInputRef} id="suite-name" type="text" value={name} onChange={(event) => { setName(event.target.value); setValidation((current) => current?.field === 'name' ? null : current); }} aria-invalid={validation?.field === 'name'} aria-describedby={validation?.field === 'name' ? 'create-suite-validation-summary' : undefined} placeholder="예: Customer Support Safety" className="h-10 w-full rounded-md border border-line-strong bg-panel px-3 text-sm text-ink" />
            </div>
            <div>
              <label htmlFor="suite-description" className="mb-1.5 block text-[13px] text-sub">설명 <span className="font-normal text-sub">(선택)</span></label>
              <textarea id="suite-description" rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="이 스위트에서 검증할 정책과 목적을 설명해 주세요." className="w-full resize-y rounded-md border border-line-strong bg-panel px-3 py-2 text-sm text-ink" />
            </div>
          </div>

          <InitialTestCasesEditor ref={editorRef} />

          {validation && <div id="create-suite-validation-summary" className="shrink-0 rounded-md bg-fail-soft px-4 py-3 text-sm text-ink"><p className="m-0 mb-1 font-semibold text-fail">입력 또는 요청을 확인해 주세요.</p><p className="m-0">{validation.message}</p></div>}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-4">
          <span className="text-xs text-sub">등록 후 현재 목록을 다시 불러옵니다.</span>
          <div className="flex gap-2">
            <button type="button" onClick={close} disabled={isSubmitting} className="h-10 rounded-md border border-line-strong bg-panel px-4 text-sm text-ink hover:bg-select disabled:text-off">취소</button>
            <button type="button" onClick={submit} disabled={isSubmitting} className="h-10 rounded-md bg-solid px-4 text-sm text-on-solid hover:opacity-90 disabled:opacity-60">{isSubmitting ? '등록 중...' : '스위트 만들기'}</button>
          </div>
        </footer>
      </section>
    </div>,
    document.body,
  );
};
