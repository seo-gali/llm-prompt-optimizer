import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { request } from 'node:http';
import { mkdir, mkdtemp, open, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { checkBrowser } from './browser.mjs';
import { hashFile, projectRoot, isModelId } from '../server/src/resource-integrity.ts';
import { runBrowserE2E } from '../tests/browser-e2e.js';
import { checkGuide } from '../tests/guide-e2e.js';

const withTests = process.argv[2] === '--with-tests';
const [option, student, ...extra] = process.argv.slice(withTests ? 3 : 2);
if (option && (option !== '--student' || !student || !isModelId(student) || extra.length)) {
  console.error('사용법: verify:release [--student <설치된 모델:태그>]');
  process.exit(1);
}

const outputRoot = resolve(projectRoot, '.release-verification');
await mkdir(outputRoot, { recursive: true });
const output = await mkdtemp(join(outputRoot, 'run-'));
const report = { startedAt: new Date().toISOString(), node: process.version, status: 'FAIL', steps: {}, calls: { ollama: 'not requested' } };
const reportFile = join(output, 'report.json');
let step = 'build';
let server;
let browser;
try {
  if (withTests) {
    step = 'tests';
    execFileSync(process.execPath, ['scripts/resources.mjs', 'verify'], { cwd: projectRoot, stdio: 'inherit' });
    const log = await open(join(output, 'tests.tap'), 'wx');
    try {
      execFileSync(process.execPath, ['--test', '--test-reporter=tap', 'server/test/*.test.ts'], {
        cwd: projectRoot, stdio: ['ignore', log.fd, 'inherit'], timeout: 180_000,
      });
    } finally {
      await log.close();
    }
    const results = await readFile(join(output, 'tests.tap'), 'utf8');
    const passed = Number(results.match(/^# pass (\d+)/m)?.[1]);
    assert(passed > 0, '통과한 테스트가 없습니다.');
    report.steps.tests = { result: 'PASS', passed };
    console.log('기존 테스트 통과', passed);
    step = 'build';
  }
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: projectRoot, stdio: 'inherit' });
  report.steps.build = 'PASS';
  report.artifacts = {};
  for (const directory of ['client/dist', 'server/dist']) {
    const entries = await readdir(resolve(projectRoot, directory), { recursive: true, withFileTypes: true });
    for (const entry of entries.filter(entry => entry.isFile()).sort((a, b) => join(a.parentPath, a.name).localeCompare(join(b.parentPath, b.name)))) {
      const path = join(entry.parentPath, entry.name);
      report.artifacts[relative(projectRoot, path).split(sep).join('/')] = await hashFile(path);
    }
  }

  step = 'http';
  const { createApp } = await import('../server/dist/app.js');
  const { listenLocal } = await import('../server/dist/local-server.js');
  const { readConfig } = await import('../server/dist/config.js');
  const config = readConfig({ OLLAMA_BASE_URL: student ? process.env.OLLAMA_BASE_URL : undefined });
  let useOllama = false;
  const fixture = 'local-team/new-model:v2';
  const digest = 'a'.repeat(64);
  const fetcher = (url, options) => {
    if (useOllama) return fetch(url, options);
    if (url.pathname === '/api/show') {
      assert.equal(JSON.parse(options.body).model, fixture);
      return Promise.resolve(Response.json({ capabilities: ['completion'] }));
    }
    assert.equal(url.pathname, '/api/tags', '모의 HTTP 점검은 Ollama 모델 조회만 허용합니다.');
    return Promise.resolve(Response.json({ models: [
      { name: fixture, digest },
      { name: 'local:latest', capabilities: ['completion', 'thinking'], digest },
      { name: 'vectors:1b', capabilities: ['embedding'], digest },
      { name: 'remote:latest', remote_model: 'other', capabilities: ['completion'], digest },
      { name: '../unsafe:latest', capabilities: ['completion'], digest },
    ] }));
  };
  server = listenLocal(createApp(config, fetcher), 0);
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const get = path => fetch(`${origin}${path}`, { redirect: 'error', signal: AbortSignal.timeout(5_000) });
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /<div id="root"><\/div>/);
  const models = await get('/api/models');
  assert.equal(models.status, 200);
  assert.deepEqual(await models.json(), { models: [fixture, 'local:latest'].map(id => ({ id, available: true })) });
  const blocked = await fetch(origin + '/api/student/run', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'vectors:1b', prompt: '벡터 모델 실행 차단' }),
  });
  assert.equal(blocked.status, 400);
  const denied = await fetch(origin + '/api/models', {
    headers: { Origin: 'http://127.0.0.1:1234' }, signal: AbortSignal.timeout(5000),
  });
  assert.equal(denied.status, 400);
  assert(!denied.headers.has('access-control-allow-origin'));
  for (const path of ['/', '/api/models']) {
    const rebound = request(origin + path, { headers: { Host: 'untrusted.example' }, signal: AbortSignal.timeout(5000) }).end();
    const [response] = await once(rebound, 'response');
    response.resume();
    assert.equal(response.statusCode, 400);
  }
  for (const response of [home, models, denied]) {
    assert.match(response.headers.get('content-security-policy') ?? '', /default-src 'self'.*frame-ancestors 'none'/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  }
  const ids = [models, blocked, denied].map(response => response.headers.get('x-request-id'));
  assert(ids.every(id => id && /^[a-f0-9-]{36}$/.test(id)) && new Set(ids).size === ids.length);
  report.steps.http = { result: 'PASS', root: home.status, models: models.status, ollama: 'mock', deniedOrigin: denied.status, deniedHost: 400, securityHeaders: true, uniqueRequestIds: ids.length };

  step = 'slowStudent';
  const { checkSlowStudent } = await import('../tests/slow-student-e2e.js');
  report.steps.slowStudent = await checkSlowStudent(createApp, config);

  step = 'load';
  const { checkLoad } = await import('../tests/load-e2e.js');
  report.steps.load = await checkLoad(createApp, config, output);

  step = 'modelVerification';
  const { checkModelVerification } = await import('../tests/model-verification-e2e.js');
  report.steps.modelVerification = await checkModelVerification(createApp, config, output);

  step = 'browser';
  const { tooling, models: recorded } = JSON.parse(await readFile(resolve(projectRoot, 'resource-hashes.json'), 'utf8'));
  const chrome = tooling.browser;
  const executablePath = await checkBrowser(chrome, message => {
    throw new Error(`브라우저 ${message} (${chrome.source})`);
  });
  const { chromium } = await import('playwright-core');
  browser = await chromium.launch({ executablePath });
  const context = await browser.newContext({ acceptDownloads: true, serviceWorkers: 'block' });
  await context.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  report.steps.browser = { ...await runBrowserE2E(page, origin), version: browser.version() };
  step = 'disconnect';
  const { checkDisconnect } = await import('../tests/disconnect-e2e.js');
  report.steps.disconnect = await checkDisconnect(browser, createApp, config, Object.keys(recorded)[0]);
  step = 'guide';
  report.steps.guide = await checkGuide(browser, resolve(projectRoot, 'index.html'));
  if (student) {
    step = 'student';
    useOllama = true;
    report.calls.ollama = 'requested';
    const listing = await get('/api/models');
    assert.equal(listing.status, 200, '로컬 Ollama 모델 조회 실패');
    assert((await listing.json()).models.some(model => model.id === student && model.available), `로컬 Ollama에 ${student} 모델이 없습니다.`);
    const response = await fetch(`${origin}/api/student/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: student, prompt: '설명 없이 OK 한 단어만 답하세요.' }),
      signal: AbortSignal.timeout(600_000),
    });
    const result = await response.json();
    assert(response.ok, result.error?.message ?? `Student HTTP ${response.status}`);
    assert(result.model === student && typeof result.output === 'string' && result.output.trim());
    report.steps.student = { result: 'PASS', model: student, httpStatus: response.status, outputLength: result.output.length };
    report.calls.ollama = 'live inference';
  }
  report.status = 'PASS';
} catch (error) {
  report.steps[step] = { result: 'FAIL', error: error.message };
  console.error(`검증 실패 (${step}): ${error.message}`);
} finally {
  const closeResults = await Promise.allSettled([
    browser?.close(),
    server?.listening && new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  ]);
  for (const close of closeResults) {
    if (close.status === 'rejected') {
      report.steps.cleanup = { result: 'FAIL', error: close.reason.message };
      report.status = 'FAIL';
    }
  }
  report.finishedAt = new Date().toISOString();
  await writeFile(reportFile, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`검증 결과 ${report.status} ${reportFile}`);
  if (report.status !== 'PASS') process.exitCode = 1;
}
