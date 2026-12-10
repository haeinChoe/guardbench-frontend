import 'vitest-browser-react';
import '../../src/index.css';
import { setRuntimeConfig } from '../../src/config/runtimeConfig';

// 컴포넌트를 직접 렌더링하는 테스트는 설정 fetch를 거치지 않으므로 여기서 넣어 둔다.
setRuntimeConfig({ dataMode: 'api', allowedModes: ['api'], apiBaseUrl: '/api/v1', environment: 'test' });
