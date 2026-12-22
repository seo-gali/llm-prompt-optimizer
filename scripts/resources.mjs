import { recordedModels, verifyDependencies, verifyOllamaModel } from '../server/src/resource-integrity.ts';

try {
  const command = process.argv[2];
  if (command === 'record') throw new Error('해시 기록 자동 덮어쓰기는 허용하지 않습니다. 출처와 변경 내용을 검토한 뒤 갱신하세요.');
  if (command !== 'verify' && command !== 'verify-models') {
    throw new Error('사용법: node scripts/resources.mjs verify|verify-models');
  }
  console.log(`의존성 SHA-256 검증 통과: ${await verifyDependencies()}개 파일`);
  if (command === 'verify-models') {
    for (const model of Object.keys(await recordedModels())) {
      await verifyOllamaModel(model);
      console.log(`모델 SHA-256 검증 통과: ${model}`);
    }
  }
} catch (error) {
  console.error(`외부 리소스 검증 중단: ${error.message}`);
  process.exitCode = 1;
}
