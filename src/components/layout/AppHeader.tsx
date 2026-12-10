import React from 'react';
import { Moon, Plus, Sun } from 'lucide-react';
import type { ViewType } from '../../types';
import type { Theme } from '../../hooks/useTheme';

export interface AppHeaderNavItem {
  view: ViewType;
  label: string;
  href: string;
}

interface AppHeaderProps {
  currentView: ViewType;
  navItems: AppHeaderNavItem[];
  newRunHref: string;
  onNavigate: (view: ViewType) => void;
  theme: Theme;
  onToggleTheme: () => void;
  /** 사용자가 고를 data mode가 둘 이상일 때만 넘긴다. */
  modeToggle?: React.ReactNode;
}

const isPlainLeftClick = (event: React.MouseEvent) => (
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
);

export const GuardBenchMark: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M10 2 3 5v5c0 4 3 7 7 8 4-1 7-4 7-8V5l-7-3Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="m7 10 2 2 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const AppHeader: React.FC<AppHeaderProps> = ({
  currentView,
  navItems,
  newRunHref,
  onNavigate,
  theme,
  onToggleTheme,
  modeToggle,
}) => {
  const linkHandler = (view: ViewType) => (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(event)) return;
    event.preventDefault();
    onNavigate(view);
  };
  const isDark = theme === 'dark';

  return (
    <header className="border-b border-line bg-panel">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-x-8 gap-y-1 px-4 sm:px-10">
        <a
          href={navItems[0]?.href ?? '/'}
          onClick={linkHandler('dashboard')}
          className="flex h-14 items-center gap-2.5 text-ink no-underline"
        >
          <GuardBenchMark />
          <span className="text-[15px] font-semibold">GuardBench</span>
        </a>

        <nav aria-label="주 메뉴" className="order-last flex w-full flex-wrap gap-x-6 sm:order-none sm:w-auto sm:flex-1">
          {navItems.map((item) => {
            const isActive = currentView === item.view || (item.view === 'result' && currentView === 'regression');
            return (
              <a
                key={item.view}
                href={item.href}
                onClick={linkHandler(item.view)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex h-12 items-center border-b-2 px-0.5 text-sm no-underline sm:h-14 ${
                  isActive
                    ? 'border-ink font-semibold text-ink'
                    : 'border-transparent text-sub hover:text-ink'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2 py-2 sm:ml-0">
          {modeToggle}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-pressed={isDark}
            aria-label="다크 모드"
            className="grid h-10 w-10 place-items-center rounded-md border border-line-strong bg-panel text-ink hover:bg-select"
          >
            {isDark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
          </button>
          <a
            href={newRunHref}
            onClick={linkHandler('new-run')}
            aria-current={currentView === 'new-run' ? 'page' : undefined}
            className={`inline-flex h-10 items-center gap-2 rounded-md bg-solid px-4 text-sm font-medium text-on-solid no-underline ${
              currentView === 'new-run' ? 'ring-2 ring-solid ring-offset-2 ring-offset-panel' : ''
            }`}
          >
            <Plus size={14} aria-hidden="true" />
            새 테스트 실행
          </a>
        </div>
      </div>
    </header>
  );
};
