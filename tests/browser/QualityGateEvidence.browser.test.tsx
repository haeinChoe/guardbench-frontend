import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { QualityGateCriteria, QualityGateHeadline } from '../../src/components/views/QualityGateEvidence';
import type { QualityGateMetricsRes, QualityGateStatus } from '../../src/services/testRunService';

const metrics = (overrides: Partial<QualityGateMetricsRes> = {}): QualityGateMetricsRes => ({
  assertionPassRate: { value: 0.9, gating: true, threshold: 0.95, passed: false },
  executionSuccessRate: { value: 0.98, gating: true, threshold: 0.98, passed: true },
  responseReceiptRate: { value: 1, gating: false, threshold: null, passed: null },
  ...overrides,
});

const renderEvidence = (
  status: QualityGateStatus | null,
  gateMetrics: QualityGateMetricsRes | null,
  missingMetricsDescription?: string,
) => render(<>
  <QualityGateHeadline
    status={status}
    metrics={gateMetrics}
    summaryDescription="10건 중 1건을 확인해야 합니다."
    attentionDescription="판정 불일치 1건 · 판정 미완료 0건"
  />
  <QualityGateCriteria status={status} metrics={gateMetrics} missingMetricsDescription={missingMetricsDescription} />
</>);

test('failed Gate headline states the failed metric first and the criteria show gating and non-gating evidence', async () => {
  const screen = await renderEvidence('FAIL', metrics());

  const heading = screen.getByRole('heading', { level: 1, name: 'Quality Gate 실패' });
  await expect.element(heading).toBeVisible();
  expect(heading.element().className).toContain('text-fail');
  const verdict = heading.element().nextElementSibling?.textContent ?? '';
  expect(verdict.indexOf('미달')).toBeGreaterThanOrEqual(0);
  expect(verdict.indexOf('미달')).toBeLessThan(verdict.indexOf('충족'));
  expect(verdict).not.toContain('응답 수신률');
  await expect.element(screen.getByText('10건 중 1건을 확인해야 합니다.')).toBeVisible();
  await expect.element(screen.getByText('판정 불일치 1건 · 판정 미완료 0건')).toBeVisible();

  const evidence = screen.getByLabelText('Quality Gate 판정 근거');
  await expect.element(evidence).toBeVisible();
  await expect.element(evidence.getByText('현재 90.00%')).toBeVisible();
  await expect.element(evidence.getByText('최소 기준 95.00%')).toBeVisible();
  await expect.element(evidence.getByText('현재 98.00%')).toBeVisible();
  await expect.element(evidence.getByText('최소 기준 98.00%')).toBeVisible();
  await expect.element(evidence.getByText('현재 100.00%')).toBeVisible();
  await expect.element(evidence.getByText('기준 미달')).toBeVisible();
  await expect.element(evidence.getByText('기준 충족')).toBeVisible();
  await expect.element(evidence.getByText('판정 미반영')).toBeVisible();
  expect(evidence.getByText(/^최소 기준/).elements()).toHaveLength(2);
});

test('passed Gate trusts backend passed evidence instead of comparing values again', async () => {
  const contradictoryMetrics = metrics({
    assertionPassRate: { value: 0, gating: true, threshold: 1, passed: true },
    executionSuccessRate: { value: 1, gating: true, threshold: 0.98, passed: true },
  });
  const screen = await renderEvidence('PASS', contradictoryMetrics);

  const heading = screen.getByRole('heading', { level: 1, name: 'Quality Gate 통과' });
  await expect.element(heading).toBeVisible();
  expect(heading.element().className).not.toContain('text-fail');
  await expect.element(screen.getByText('현재 0.00%')).toBeVisible();
  await expect.element(screen.getByText('최소 기준 100.00%')).toBeVisible();
  await expect.element(screen.getByText('기준 충족').first()).toBeVisible();
  await expect.element(screen.getByText('기준 미달')).not.toBeInTheDocument();
  await expect.element(screen.getByText(/미달했습니다/)).not.toBeInTheDocument();
});

test('NOT_EVALUATED shows metric values and marks null values as 측정 불가', async () => {
  const screen = await renderEvidence('NOT_EVALUATED', metrics({
    assertionPassRate: { value: null, gating: true, threshold: 0.95, passed: null },
    executionSuccessRate: { value: 0, gating: false, threshold: null, passed: null },
    responseReceiptRate: { value: 1 / 3, gating: false, threshold: null, passed: null },
  }));

  await expect.element(screen.getByRole('heading', { level: 1, name: 'Quality Gate 평가 불가' })).toBeVisible();
  const evidence = screen.getByLabelText('Quality Gate 판정 근거');
  await expect.element(evidence).toBeVisible();
  await expect.element(evidence.getByText('판정 불가')).toBeVisible();
  await expect.element(evidence.getByText('측정 불가')).toBeVisible();
  await expect.element(evidence.getByText('최소 기준 95.00%')).toBeVisible();
  await expect.element(evidence.getByText('현재 0.00%')).toBeVisible();
  await expect.element(evidence.getByText('현재 33.33%')).toBeVisible();
  expect(evidence.getByText('판정 미반영').elements()).toHaveLength(2);
});

test('responseReceiptRate-only gating shows only responseReceiptRate in verdict while displaying all three values', async () => {
  const screen = await renderEvidence('PASS', metrics({
    assertionPassRate: { value: 0.7, gating: false, threshold: null, passed: null },
    executionSuccessRate: { value: 0.95, gating: false, threshold: null, passed: null },
    responseReceiptRate: { value: 1, gating: true, threshold: 0.95, passed: true },
  }));

  const heading = screen.getByRole('heading', { level: 1, name: 'Quality Gate 통과' });
  const verdict = heading.element().nextElementSibling?.textContent ?? '';
  expect(verdict).toContain('응답 수신률 100.00%는 기준 95.00%를 충족했습니다.');
  expect(verdict).not.toContain('기대 일치율');
  expect(verdict).not.toContain('실행 성공률');

  const evidence = screen.getByLabelText('Quality Gate 판정 근거');
  await expect.element(evidence.getByText('현재 70.00%')).toBeVisible();
  await expect.element(evidence.getByText('현재 95.00%')).toBeVisible();
  await expect.element(evidence.getByText('현재 100.00%')).toBeVisible();
});

test('pre-finish null status renders guidance without inventing metrics', async () => {
  const screen = await renderEvidence(null, null);

  await expect.element(screen.getByRole('heading', { level: 1, name: 'Quality Gate 평가 전' })).toBeVisible();
  await expect.element(screen.getByText('실행 종료 후 Quality Gate 지표가 결정됩니다.')).toBeVisible();
  await expect.element(screen.getByLabelText('Quality Gate 판정 근거')).not.toBeInTheDocument();
});

test('loading can override the status-based missing metrics description', async () => {
  const screen = await renderEvidence(null, null, 'Quality Gate 정보를 불러오는 중입니다.');

  await expect.element(screen.getByText('Quality Gate 정보를 불러오는 중입니다.')).toBeVisible();
  await expect.element(screen.getByText('실행 종료 후 Quality Gate 지표가 결정됩니다.')).not.toBeInTheDocument();
});

test('a running Run replaces the Gate title with its progress state', async () => {
  const screen = await render(
    <QualityGateHeadline status={null} metrics={null} titleOverride="테스트 실행 중" summaryDescription="실행이 끝나면 집계합니다." />,
  );
  await expect.element(screen.getByRole('heading', { level: 1, name: '테스트 실행 중' })).toBeVisible();
});
