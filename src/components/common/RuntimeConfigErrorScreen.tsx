export function RuntimeConfigErrorScreen({ message }: { message: string }) {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <main className="mx-auto w-full max-w-[640px] px-4 pt-16">
        <section role="alert" className="flex flex-col gap-3 rounded-lg border border-line bg-panel p-6">
          <h1 className="m-0 text-xl font-semibold">실행 설정 오류로 화면을 열 수 없습니다.</h1>
          <p className="m-0 break-words text-fail">{message}</p>
          <p className="m-0 text-sub">배포 환경의 설정 파일을 확인한 뒤 새로고침해 주세요.</p>
        </section>
      </main>
    </div>
  );
}
