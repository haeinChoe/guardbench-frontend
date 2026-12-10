import assert from 'node:assert/strict';
import test from 'node:test';

import { classifyChangedPaths, resolveChangeScope } from './ci-change-scope.mjs';

test('documentation-only changes skip application verification and iac dispatch', () => {
  assert.deepEqual(
    classifyChangedPaths(['README.md', 'docs/operations/frontend-deployment.md']),
    { verificationRequired: false, dispatchRequired: false },
  );
});

test('source and web assets require verification and iac dispatch', () => {
  assert.deepEqual(classifyChangedPaths(['src/App.tsx']), {
    verificationRequired: true,
    dispatchRequired: true,
  });
  assert.deepEqual(classifyChangedPaths(['public/robots.txt']), {
    verificationRequired: true,
    dispatchRequired: true,
  });
});

test('tests, tooling, and workflow changes require verification without iac dispatch', () => {
  for (const path of [
    'scripts/ci-change-scope.mjs',
    'tests/browser/run.browser.test.tsx',
    '.github/workflows/ci.yml',
    'tsconfig.browser.json',
    'vitest.config.ts',
    '.node-version',
  ]) {
    assert.deepEqual(classifyChangedPaths([path]), {
      verificationRequired: true,
      dispatchRequired: false,
    });
  }
});

test('build dependency changes require verification and iac dispatch', () => {
  assert.deepEqual(classifyChangedPaths(['package-lock.json']), {
    verificationRequired: true,
    dispatchRequired: true,
  });
});

test('mixed documentation and source changes use the source verification scope', () => {
  assert.deepEqual(classifyChangedPaths(['docs/testing.md', 'src/App.tsx']), {
    verificationRequired: true,
    dispatchRequired: true,
  });
});

test('manual verification always runs and never dispatches to iac', () => {
  assert.deepEqual(resolveChangeScope('workflow_dispatch', '', ['src/App.tsx']), {
    verificationRequired: true,
    dispatchRequired: false,
  });
});

test('initial push verifies without triggering iac dispatch', () => {
  assert.deepEqual(resolveChangeScope('push', '0000000000000000000000000000000000000000', []), {
    verificationRequired: true,
    dispatchRequired: false,
  });
});
