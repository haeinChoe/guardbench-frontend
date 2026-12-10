import React from 'react';
import type { DataMode } from '../../config/runtimeConfig';
import { DATA_MODE_LABEL } from './dataModeLabels';

interface DataModeToggleProps {
  modes: DataMode[];
  activeMode: DataMode;
  onSelect: (mode: DataMode) => void;
}

export const DataModeToggle: React.FC<DataModeToggleProps> = ({ modes, activeMode, onSelect }) => (
  <div role="group" aria-label="데이터 모드" className="flex h-10 rounded-md border border-line-strong bg-panel p-0.5">
    {modes.map((mode) => {
      const isActive = mode === activeMode;
      return (
        <button
          key={mode}
          type="button"
          aria-pressed={isActive}
          onClick={() => {
            if (!isActive) onSelect(mode);
          }}
          className={`rounded px-3 text-sm ${isActive ? 'bg-solid font-semibold text-on-solid' : 'text-sub hover:bg-select hover:text-ink'}`}
        >
          {DATA_MODE_LABEL[mode]}
        </button>
      );
    })}
  </div>
);
