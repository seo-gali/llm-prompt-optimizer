import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { isDeepStrictEqual, parseEnv } from 'node:util';
import { dependencyFiles, hashFile, installedRecord, modelDirectory, modelFiles, recordedModels, verifyDependencies, verifyModelFiles } from '../server/src/resource-integrity.ts';
import { checkBrowser } from './browser.mjs';
import { verifyFont } from './font.mjs';

const record = JSON.parse(await readFile('resource-hashes.json', 'utf8'));
const { browser, pnpm } = record.tooling;

function failure(message) {
  console.error('오류', message);
  process.exitCode = 1;
}

async function check(label, action) {
  try {
    console.log(label, await action());
  } catch (error) {
    failure(label + ' ' + error.message);
  }
}

async function verifyFile(path, expected) {
  if (await hashFile(path) !== expected) throw new Error('SHA-256 불일치');
  return '일치';
}

async function inspectResources() {
  await check('pnpm-lock.yaml', () => verifyFile('pnpm-lock.yaml', record.lockfileSha256));
  await check('pnpm-workspace.yaml', () => verifyFile('pnpm-workspace.yaml', record.workspaceSha256));
  await check('의존성', async () => {
    const actual = await dependencyFiles();
    for (const path of new Set([...Object.keys(record.files), ...Object.keys(actual)])) {
      const before = record.files[path];
      const after = actual[path];
      if (!before) failure('추가 ' + path);
      else if (!after) failure('누락 ' + path);
      else if (before.kind !== after.kind || before.sha256 !== after.sha256) failure('변경 ' + path);
    }
    return Object.keys(actual).length + '개 조사';
  });
  for (const [model, info] of Object.entries(await recordedModels())) {
    const { files } = await installedRecord(model, info);
    for (const [name, digest] of Object.entries(files)) {
      try {
        await verifyModelFiles({ [name]: digest }, modelDirectory());
      } catch (error) {
        failure(model + ' ' + info.source + ' ' + error.message);
      }
    }
  }
}

async function checkPort(port) {
  const server = createServer();
  await new Promise((accept, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => server.close(accept));
  });
  return '사용 가능';
}

async function environment() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  console.log('Node.js', process.version, process.platform, process.arch);
  if (major < 24 || (major === 24 && minor < 12)) failure('Node.js 24.12 이상 필요');
  await verifyDependencies();
  const { readConfig } = await import('../server/src/config.ts');
  const { createOllamaClient } = await import('../server/src/services/ollama-client.ts');
  const env = await readFile(resolve('.env'), 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  const config = readConfig({ ...parseEnv(env), ...process.env });
  await check('API ' + config.port, () => checkPort(config.port));
  await check('Vite 5173', () => checkPort(5173));
  if (config.port === 5173) failure('API와 Vite 포트 중복');
  await check('Ollama ' + config.ollamaBaseUrl, async () => {
    const models = await createOllamaClient(config.ollamaBaseUrl, fetch, 5000).models();
    const recorded = await recordedModels();
    for (const model of models) {
      console.log(model.id, model.available ? '설치됨' : 'digest 확인 불가');
      if (!recorded[model.id]) continue;
      // 가중치를 읽지 않고 manifest 기준으로 실행 차단 여부 확인
      const { apiDigest, ...actual } = await modelFiles(model.id);
      if (!isDeepStrictEqual(actual, await installedRecord(model.id, recorded[model.id]))) failure(model.id + ' 해시 기록과 설치된 manifest 불일치');
    }
    if (!models.some(model => model.available)) throw new Error('사용 가능한 Student 없음');
    return '연결 성공';
  });
}

try {
  if (record.platform !== process.platform || record.arch !== process.arch || record.format !== 1) {
    failure('해시 기록 형식 또는 운영체제/아키텍처 불일치');
  }
  await check('pnpm ' + pnpm.version + ' ' + pnpm.source, () => verifyFile(pnpm.path, pnpm.sha256));
  await check('글꼴', verifyFont);
  console.log('Chrome', browser.version, browser.source);
  await checkBrowser(browser, failure);
  if (process.argv[2] === 'diff') await inspectResources();
  else await environment();
  if (!process.exitCode) console.log('점검 통과');
} catch (error) {
  failure(error.message);
}
