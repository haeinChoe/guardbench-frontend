// 겹치는 surface의 순서. 머리 영역은 문서 흐름 안에 있어 별도 layer가 없다.
export const LAYER_CLASS = {
  dialog: 'z-[60]',
  toast: 'z-[70]',
} as const;
