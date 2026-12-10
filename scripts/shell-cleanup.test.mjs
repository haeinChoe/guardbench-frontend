import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const header = readFileSync(new URL('../src/components/layout/AppHeader.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

test('the application header shows only navigation, data mode, theme and new-run actions', () => {
  for (const removedText of ['AP-NORTHEAST-2', 'MVP', '문서', '해인', 'onHelpClick', 'UserRound', '시스템 상태']) {
    assert.doesNotMatch(header, new RegExp(removedText));
  }
  assert.match(header, /aria-label="주 메뉴"/);
  assert.match(header, /aria-pressed=\{isDark\}/);
});

test('the old sidebar shell and architecture demo are removed', () => {
  assert.equal(existsSync(new URL('../src/components/layout/Sidebar.tsx', import.meta.url)), false);
  assert.equal(existsSync(new URL('../src/components/layout/Topbar.tsx', import.meta.url)), false);
  assert.doesNotMatch(app, /ArchitectureView|view === 'architecture'/);
  assert.equal(existsSync(new URL('../src/components/views/ArchitectureView.tsx', import.meta.url)), false);
  assert.equal(existsSync(new URL('../src/mocks/mockData.ts', import.meta.url)), false);
});
