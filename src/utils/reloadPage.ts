/** 페이지를 다시 불러온다. `location.reload`는 browser test에서 바꿀 수 없어 모듈로 분리한다. */
export function reloadPage(): void {
  window.location.reload();
}
