import React from 'react';
import type { StatItem } from '../../types';

/**
 * 큰 숫자 하나와 이름표. 배경 상자 없이 숫자 크기로 위계를 만든다.
 * tone이 fail이면 확인이 필요한 수치로 강조한다.
 */
export const StatCard: React.FC<StatItem> = ({ label, value, note, tone }) => (
  <div>
    <dt className="text-xs text-sub">{label}</dt>
    <dd className={`gb-num m-0 mt-1 text-[44px] font-medium leading-none tracking-tight ${tone === 'fail' ? 'text-fail' : 'text-ink'}`}>
      {value}
    </dd>
    {note && <dd className="m-0 mt-2 text-xs text-sub">{note}</dd>}
  </div>
);
