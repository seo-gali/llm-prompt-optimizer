import { verifyDependencies } from './resource-integrity.ts';
import { listenLocal } from './local-server.ts';

try {
  await verifyDependencies();
  const { createApp } = await import('./app.ts');
  const { readConfig } = await import('./config.ts');
  const config = readConfig();
  const server = listenLocal(createApp(config), config.port);
  server.once('listening', () => {
    console.log(`LLM Prompt Optimizer API: http://127.0.0.1:${config.port}`);
  });
  server.once('close', () => {
    console.log('마지막 앱 창이 닫혀 로컬 서버를 종료합니다.');
    process.send?.('prompt-optimizer:closed');
  });
  server.on('error', () => {
    console.error('서버를 시작할 수 없습니다. PORT 사용 여부를 확인해 주세요.');
    process.exitCode = 1;
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : '서버 설정 오류');
  process.exitCode = 1;
}
