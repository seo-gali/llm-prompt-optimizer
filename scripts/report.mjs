import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { changedFiles, git } from './git.mjs';

const root = '.release-verification';

async function latestReport() {
  let latest;
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^run-[a-zA-Z0-9]{6}$/.test(entry.name)) continue;
    const path = join(root, entry.name, 'report.json');
    try {
      const report = JSON.parse(await readFile(path, 'utf8'));
      if (!latest || report.startedAt > latest.startedAt) latest = { ...report, path };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return latest;
}

async function results(report) {
  if (!report) return ['검증 기록 없음. `node scripts/pnpm.mjs run verify:all` 실행 필요.'];
  const lines = [
    '- 실행 시각(UTC) ' + report.startedAt + ' · ' + report.status + ' · ' + report.node,
    '- 근거 파일 `' + report.path + '`',
  ];
  for (const [name, label] of Object.entries({
    tests: '기존 테스트', build: '빌드', http: '서버 HTTP', slowStudent: '느린 Student 모의 실행',
    browser: '모의 브라우저 E2E', guide: '소개 페이지 접근성 E2E',
    student: '실제 Ollama 추론', cleanup: '종료 처리',
  })) {
    const step = report.steps[name];
    if (!step && name === 'cleanup') continue;
    let description = step?.result ?? step ?? '미실행';
    if (step?.passed) description += ' ' + step.passed + '개';
    if (step?.model) description += ' ' + step.model;
    if (step?.version) description += ' Chrome ' + step.version;
    if (step?.error) description += ' — ' + step.error;
    lines.push('- ' + label + ' ' + description);
  }
  if (report.steps.tests) {
    const path = join(dirname(report.path), 'tests.tap');
    try {
      const tap = await readFile(path, 'utf8');
      lines.push('- 테스트 로그 `' + path + '`');
      for (const failure of tap.matchAll(/^not ok \d+ - (.+)$/gm)) lines.push('  - 실패 ' + failure[1]);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      lines.push('- 테스트 로그 미생성');
    }
  }
  lines.push('- OpenAI 실호출 ' + (report.calls?.openAI === 'disabled' ? '비활성화' : '기록 확인 필요'));
  return lines;
}

async function generate() {
  const mode = process.argv[2];
  assert(['report', 'handoff'].includes(mode));
  await mkdir(root, { recursive: true });
  const report = await latestReport();
  const changed = changedFiles();
  const files = changed.length ? changed : git('diff-tree', '--root', '--no-commit-id', '--name-only', '-r', '-z', 'HEAD').split('\0').filter(Boolean);
  const handoff = mode === 'handoff';
  const lines = [
    '# LLM Prompt Optimizer — ' + (handoff ? '작업 인수인계' : '작업 결과'),
    '', '생성 시각(UTC) ' + new Date().toISOString(), '',
    '현재 브랜치 `' + git('branch', '--show-current') + '` · HEAD `' + git('rev-parse', 'HEAD') + '`',
    '', changed.length ? '## 커밋 전 변경 파일' : '## 마지막 커밋의 변경 파일', '',
    ...files.map(path => '- `' + path + '`'),
    '', '## 가장 최근에 종료된 검증', '',
    '아래 결과는 표시된 실행 시점 기준이다. 이후 변경 사항은 별도 검증이 필요하다.', '',
    ...await results(report), '',
  ];
  if (handoff) {
    lines.push('## 프로젝트와 다음 작업', '',
      'LLM Prompt Optimizer는 로컬 Student의 답변을 사용자가 평가하고, 요청한 경우에만 Teacher가 수정안을 작성하는 앱이다. 목표는 같은 Student의 직전 결과와 재실행 결과를 비교하는 것이다.', '',
      'React 화면은 client/src/App.tsx, Express API는 server/src/app.ts, 외부 연동은 server/src/services, 무결성 기준은 resource-hashes.json에서 확인한다. 패키지 관리는 프로젝트의 pnpm 실행기를 사용한다.', '',
      'AGENTS.md와 CHATGPT-HANDOFF.md에서 목표와 기존 의사결정을 확인한다. 현재 상태는 소스와 실행 기록을 우선한다.',
      '', '1. `node scripts/pnpm.mjs run env:check`로 로컬 환경을 점검한다.',
      report?.status === 'PASS' && report.steps.tests?.result === 'PASS'
        ? '2. 최근 통합 검증 이후 변경 여부와 실제 Student 검증 필요성을 확인한다.'
        : '2. 위 실패 원인 또는 미실행 단계를 확인하고 `node scripts/pnpm.mjs run verify:all`로 검증한다.',
      '3. 사용자가 선택한 로컬 Ollama Student로 먼저 실행하고 사용자 평가를 기다린다. 수정안은 사용자가 확인한 뒤 같은 Student로 재실행한다.',
      '4. 유료 OpenAI 호출과 원격 푸시는 각각 사용자 승인 범위를 확인한다. Pi 파일 작업 여부는 실제 파일과 Git 기록으로 검증한다.', '');
  }
  const directory = await mkdtemp(join(root, mode + '-'));
  const path = join(directory, mode + '.md');
  await writeFile(path, lines.join('\n'), { flag: 'wx' });
  console.log(path);
}

await generate();
