const pad = (value: number) => String(value).padStart(2, '0');

const parse = (value: string | null | undefined) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** 목록용 짧은 시각. 예: 12-04 09:31 (사용자 지역 시간) */
export const formatShortDateTime = (value: string | null | undefined) => {
  const date = parse(value);
  if (!date) return '—';
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** 상세용 전체 시각. 예: 2026-12-04 09:31:02 (사용자 지역 시간) */
export const formatFullDateTime = (value: string | null | undefined) => {
  const date = parse(value);
  if (!date) return '—';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};
