// (f) api mode가 처음 받는 chunk에 demo 코드와 fixture가 들어가지 않는다.
// data mode는 실행 시점 설정이라 빌드 결과는 하나다. demo는 동적 import로만 닿아야 한다.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

test('the initial chunks contain no demo code or fixtures', async (t) => {
  const outDir = mkdtempSync(join(tmpdir(), 'guardbench-bundle-'));
  t.after(() => rmSync(outDir, { recursive: true, force: true }));
  const { output } = await build({
    root: fileURLToPath(new URL('..', import.meta.url)),
    logLevel: 'silent',
    build: { outDir, write: false },
  });

  const chunks = new Map(output.filter((file) => file.type === 'chunk').map((chunk) => [chunk.fileName, chunk]));
  const initial = new Set();
  const visit = (fileName) => {
    if (initial.has(fileName) || !chunks.has(fileName)) return;
    initial.add(fileName);
    chunks.get(fileName).imports.forEach(visit);
  };
  [...chunks.values()].filter((chunk) => chunk.isEntry).forEach((chunk) => visit(chunk.fileName));
  assert.ok(initial.size > 0);

  const isDemoModule = (id) => id.replaceAll('\\', '/').includes('/src/demo/');
  for (const fileName of initial) {
    const chunk = chunks.get(fileName);
    assert.deepEqual(chunk.moduleIds.filter(isDemoModule), [], fileName);
    for (const marker of ['demo adapter에 없는 요청', '교통테스트스위트', 'target.example.com/v1']) {
      assert.ok(!chunk.code.includes(marker), `${fileName}에 "${marker}"가 있습니다.`);
    }
  }

  // 검사가 헛돌지 않도록, demo 모듈은 초기 chunk가 아닌 곳에 실제로 있어야 한다.
  const lazy = [...chunks.values()].filter((chunk) => !initial.has(chunk.fileName));
  assert.ok(lazy.some((chunk) => chunk.moduleIds.some(isDemoModule) && chunk.code.includes('교통테스트스위트')));
});
