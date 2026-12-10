import type { ApiResponseEnvelope } from '../services/apiClient';

/** 실제 API의 오류 응답이 되는 예외. */
export class DemoHttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors?: Array<{ field: string; message: string }>;

  constructor(
    status: number,
    code: string,
    message: string,
    fieldErrors?: Array<{ field: string; message: string }>,
  ) {
    super(message);
    this.name = 'DemoHttpError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

const json = <T,>(envelope: ApiResponseEnvelope<T>, headers: Record<string, string> = {}) => new Response(
  JSON.stringify(envelope),
  { status: envelope.httpStatus, headers: { 'Content-Type': 'application/json', ...headers } },
);

export const success = <T,>(data: T, httpStatus = 200, location?: string) => json(
  { httpStatus, message: '요청에 성공했습니다.', data },
  location ? { Location: location } : {},
);

export const noContent = () => new Response(null, { status: 204 });

export const failure = (error: DemoHttpError) => json({
  httpStatus: error.status,
  message: error.message,
  data: { code: error.code, ...(error.fieldErrors ? { errors: error.fieldErrors } : {}) },
});

export const validationError = (field: string, message: string) => new DemoHttpError(
  400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', [{ field, message }],
);

export const suiteNotFound = () => new DemoHttpError(404, 'TEST_SUITE_NOT_FOUND', 'TestSuite를 찾을 수 없습니다.');
export const testCaseNotFound = () => new DemoHttpError(404, 'TEST_CASE_NOT_FOUND', 'TestCase를 찾을 수 없습니다.');
export const runNotFound = () => new DemoHttpError(404, 'TEST_RUN_NOT_FOUND', 'TestRun을 찾을 수 없습니다.');
export const resultNotFound = () => new DemoHttpError(404, 'TEST_RUN_RESULT_NOT_FOUND', 'TestRun 결과를 찾을 수 없습니다.');
export const runNotFinished = () => new DemoHttpError(409, 'TEST_RUN_NOT_FINISHED', 'TestRun이 아직 종료되지 않았습니다.');
export const runsNotComparable = () => new DemoHttpError(409, 'TEST_RUNS_NOT_COMPARABLE', '두 TestRun은 비교할 수 없습니다.');
export const idempotencyConflict = () => new DemoHttpError(
  409, 'IDEMPOTENCY_KEY_CONFLICT', 'Idempotency-Key가 다른 요청에 이미 사용되었습니다.',
);
