import { StrictMode, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import App from './App';
import { RuntimeConfigErrorScreen } from './components/common/RuntimeConfigErrorScreen';
import { fetchRuntimeConfig, setRuntimeConfig } from './config/runtimeConfig';

/** 실행 설정을 한 번 읽고, 성공하면 App을, 실패하면 원인을 담은 오류 화면을 렌더링한다. */
export async function startApp(root: Root): Promise<void> {
  let screen: ReactNode;
  try {
    setRuntimeConfig(await fetchRuntimeConfig());
    screen = <App />;
  } catch (error) {
    screen = (
      <RuntimeConfigErrorScreen
        message={error instanceof Error ? error.message : '실행 설정을 읽지 못했습니다.'}
      />
    );
  }
  root.render(<StrictMode>{screen}</StrictMode>);
}
