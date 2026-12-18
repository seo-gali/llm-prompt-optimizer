import { verifyDependencies } from './resource-integrity.ts';

try {
  await verifyDependencies();
  const { createApp } = await import('./app.ts');
  const { readConfig } = await import('./config.ts');
  const config = readConfig();
  const server = createApp(config).listen(config.port, '127.0.0.1', () => {
    console.log(`LLM Prompt Optimizer API: http://127.0.0.1:${config.port}`);
  });
  server.on('error', () => {
    console.error('서버를 시작할 수 없습니다. PORT 사용 여부를 확인해 주세요.');
    process.exitCode = 1;
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : '서버 설정 오류');
  process.exitCode = 1;
}
