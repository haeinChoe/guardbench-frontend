import { afterEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { AppHeader } from '../../src/components/layout/AppHeader';
import { THEME_STORAGE_KEY, initialTheme, useTheme } from '../../src/hooks/useTheme';

const navItems = [
  { view: 'dashboard' as const, label: '대시보드', href: '/' },
  { view: 'suites' as const, label: '테스트 스위트', href: '/suites' },
  { view: 'runs' as const, label: '실행 이력', href: '/runs' },
];

const Harness = ({ onNavigate = vi.fn() }: { onNavigate?: (view: string) => void }) => {
  const { theme, toggleTheme } = useTheme();
  return <AppHeader
    currentView="runs"
    navItems={navItems}
    newRunHref="/runs/new"
    onNavigate={onNavigate}
    theme={theme}
    onToggleTheme={toggleTheme}
  />;
};

afterEach(() => {
  window.localStorage.removeItem(THEME_STORAGE_KEY);
  document.documentElement.removeAttribute('data-theme');
  vi.restoreAllMocks();
});

test('theme toggle exposes its state, applies data-theme and persists the choice', async () => {
  document.documentElement.setAttribute('data-theme', 'light');
  const screen = await render(<Harness />);
  const toggle = screen.getByRole('button', { name: '다크 모드' });

  await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  expect(getComputedStyle(document.body).backgroundColor).not.toBe('rgb(246, 246, 243)');

  await toggle.click();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
});

test('initial theme prefers the stored choice over the OS setting', () => {
  window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);
  expect(initialTheme()).toBe('dark');

  window.localStorage.removeItem(THEME_STORAGE_KEY);
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
  expect(initialTheme()).toBe('dark');
});

test('main navigation marks the current view and keeps plain clicks in the app', async () => {
  document.documentElement.setAttribute('data-theme', 'light');
  const onNavigate = vi.fn();
  const screen = await render(<Harness onNavigate={onNavigate} />);
  const nav = screen.getByRole('navigation', { name: '주 메뉴' });

  await expect.element(nav.getByRole('link', { name: '실행 이력' })).toHaveAttribute('aria-current', 'page');
  await expect.element(nav.getByRole('link', { name: '대시보드' })).not.toHaveAttribute('aria-current');
  await nav.getByRole('link', { name: '테스트 스위트' }).click();
  expect(onNavigate).toHaveBeenCalledWith('suites');
  expect(window.location.pathname).not.toBe('/suites');
});
