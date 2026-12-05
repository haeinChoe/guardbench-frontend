import React from 'react';

/**
 * 상태를 색만으로 전하지 않기 위해 모양을 함께 쓴다.
 * - square: 확인이 필요한 나쁜 결과(실패, 차단 누락, 실행 오류)
 * - square-outline: 주의가 필요한 결과(과차단, 부분 완료, 평가 불가)
 * - dot: 기대대로 된 결과(통과, 정상 차단, 정상 완료)
 * - ring: 기대대로 된 결과의 다른 종류(정상 허용) 또는 진행 중
 * - ring-dashed: 아직 정해지지 않은 상태(대기, 평가 전)
 */
export type StatusShape = 'square' | 'square-outline' | 'dot' | 'ring' | 'ring-dashed' | 'none';
export type StatusTone = 'fail' | 'pass' | 'warn' | 'accent' | 'neutral';

const toneText: Record<StatusTone, string> = {
  fail: 'text-fail',
  pass: 'text-pass',
  warn: 'text-warn',
  accent: 'text-accent',
  neutral: 'text-sub',
};

const shapeClass: Record<Exclude<StatusShape, 'none'>, string> = {
  square: 'bg-current',
  'square-outline': 'border-solid border-current',
  dot: 'rounded-full bg-current',
  ring: 'rounded-full border-solid border-current',
  'ring-dashed': 'rounded-full border-dashed border-current',
};

interface StatusGlyphProps {
  shape: StatusShape;
  tone: StatusTone;
  size?: number;
  className?: string;
}

export const StatusGlyph: React.FC<StatusGlyphProps> = ({ shape, tone, size = 8, className = '' }) => {
  if (shape === 'none') return null;
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 box-border ${shapeClass[shape]} ${toneText[tone]} ${className}`}
      // 큰 표식은 선도 굵게 해 작은 표식과 같은 인상을 유지한다.
      style={{ width: size, height: size, borderWidth: shape === 'square' || shape === 'dot' ? 0 : Math.max(1.5, size / 6) }}
    />
  );
};

interface StatusMarkProps {
  shape: StatusShape;
  tone: StatusTone;
  label: React.ReactNode;
  /** 글자도 상태 색으로 칠할지. 나쁜 결과만 강조하고 나머지는 본문색을 쓴다. */
  emphasize?: boolean;
  className?: string;
}

export const StatusMark: React.FC<StatusMarkProps> = ({ shape, tone, label, emphasize = false, className = '' }) => (
  <span
    className={`inline-flex items-center gap-2 whitespace-nowrap ${
      emphasize ? `${toneText[tone]} font-semibold` : 'text-ink'
    } ${className}`}
  >
    <StatusGlyph shape={shape} tone={tone} />
    {label}
  </span>
);
