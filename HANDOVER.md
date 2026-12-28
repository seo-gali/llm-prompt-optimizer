# 인수인계: 전면 정비 작업 (다른 AI용)

작성 2026-12-29. 브랜치 `compute-wins/dependency-io`. 변경은 같은 브랜치에 커밋.

## 1. 요청 요약

- 불필요 코드·의존성·과도한 설계 제거, 모듈 응집도↑ 결합도↓, 기존 코드 재사용
- 누수·동시성 점검, 부하·예외 E2E, 재현한 버그 수정, 퇴행 0건
- UI/UX 전면 재설계 (가로 스크롤 제거, 링크·버튼 점검, 모바일 메뉴, 파비콘, 제목, 메타 설명, 푸터, 404, 저작권 연도, 이미지 압축, 성공·오류 메시지, 플레이스홀더·미사용 메뉴 제거, 로고·전화번호·이메일 클릭)
- 1차 정비 뒤 최대 2회 반복 개선. 2회 연속 성과가 없으면 최적 버전 유지
- 같은 조건의 성능 비교표와 UI 전후 이미지 제출. 데이터 조작 금지
- 전화번호·이메일은 페이지에 없으므로 만들지 않음

## 2. 지켜야 할 규칙

`AGENTS.md`와 사용자 전역 지침을 먼저 읽는다. 핵심: 한국어 응답, pnpm만 사용(`node scripts/pnpm.mjs`), 신규 테스트는 E2E만, 같은 검증은 최대 3번, 해시 기록 자동 덮어쓰기 금지, OpenAI 실호출 금지, 스크린샷 확인은 `screen-check` 에이전트에 위임, 배포·push는 요청받은 때만.

## 3. 실행 방법 (PowerShell)

```powershell
Set-Location D:\01_Programming\04_AI\02_LLM\LLM-Prompt-Optimizer
node scripts/pnpm.mjs run verify:all                                   # 서버 테스트 + 빌드 + E2E
node .release-verification/overhaul/capture-guide.run.mjs              # 안내 이미지 재촬영 (빌드 후)
node .release-verification/overhaul/compare.mjs                        # 서버 전후 비교
node .release-verification/compute-ff651c45/visual/audit.mjs before run-OAggB7 bench-only  # UI 성능 (변경 전)
```

검증 결과는 `.release-verification/run-*/report.json`.

## 4. 기준선 (변경 전)

- 커밋 `aef2778`, `verify:all` 통과: `.release-verification/run-5nFtBI`
- 변경 전 빌드: `.release-verification/overhaul/before/`
- 변경 전 화면·UI 성능: `.release-verification/compute-ff651c45/visual/before/evidence-1798493564057/`
- `.release-verification/`은 Git 제외 폴더. 지우면 기준선이 사라진다.

## 5. 지금까지 바꾼 것

- 앱: `App.tsx`를 `hooks/`(useDraft, useModels, useStudentRun)와 `ExportPanel`, `WorkspaceHeader`, `Icon`으로 분리. 화면 재설계, `favicon.svg`, `404.html`
- 서버: 정적 화면·창 추적·404를 `local-server.ts`로 이동, 모델 기능 조회 동시 8개, 답변 1,048,576자 상한, 깨진 UTF-8은 502, 본문 상한 256KB
- 스크립트: `pnpm.mjs`가 Windows의 `System32\tar.exe`를 지정
- 소개 페이지: `index.html` 재설계, `404.html`, 안내 이미지 PNG → WebP 재촬영
- 테스트: `tests/load-e2e.js` 추가, `browser-e2e.js`·`guide-e2e.js` 보강

## 6. 재현해서 고친 결함

| 결함 | 재현 |
|---|---|
| 수정안을 실행하지 않고 「결과 확정」하면 확정 결과와 다른 프롬프트가 복사됨 | 실행 → 개선 요청 → 수정 요청 → 결과 확정 → 복사 |
| Ollama의 깨진 UTF-8이 연결 실패(503)로 표시됨 | `compare.mjs`의 `invalidUtf8` |
| 끝없는 답변이 메모리에 제한 없이 쌓임 | `compare.mjs`의 `oversizedAnswer` |
| 길이 제한 안의 입력이 본문 128KB 제한에 걸림 | `compare.mjs`의 `escapedMaxInput` |
| Git Bash에서 설치 진입점이 GNU tar를 잡아 실패 | Git Bash에서 `node scripts/pnpm.mjs run build` |

## 7. 결과와 남은 일

- 최종 `verify:all` 통과: `.release-verification/run-F4id9l` (앞선 3회 실패 뒤 사용자 승인으로 1회 추가)
- 반복 개선: 2차(실행 진행 상태를 외부 저장소로 분리) 채택, 3차(CSS contain)는 개선 없어 되돌림. 반복 한도 도달
- 성능 원본: `.release-verification/overhaul/server-compare.json`, `.release-verification/compute-ff651c45/visual/{before,iter1,after,iter2,iter3}/evidence-*/report.json` (`visual/bench.mjs`)
- 화면 비교: `.release-verification/overhaul/compare/`
- 남은 일: PR 생성과 병합은 요청 시

| 항목 | 변경 전 | 변경 후 |
|---|---|---|
| 모델 목록 지연, 4개 (기능 조회 20ms 모의) | 115ms | 26ms |
| 같은 조건, 32개 | 779ms | 92ms |
| 같은 조건, 200개 | 4,799ms | 605ms |
| UI 시나리오 스크립트 시간 (3회의 중앙값) | 96.9ms | 53.9ms |
| 재실행 구간 스크립트 시간 | 45.3ms | 21.1ms |
| UI 시나리오 작업 시간 | 459.1ms | 381.9ms |
| GC 후 힙 | 3.88MiB | 3.98MiB |
| DOM 노드 | 327 | 374 |
| JS / CSS | 239,003 / 9,290B | 241,990 / 12,772B |
| 안내 이미지 4장 (다시 촬영해 내용과 크기가 다름) | 264,772B | 78,716B |

## 8. 로그·캐시 조사 방법 (읽기 전용)

대상: `%LOCALAPPDATA%\Temp\claude`, `%USERPROFILE%\.codex`, `%USERPROFILE%\.claude`, `%LOCALAPPDATA%\Ollama`, `%LOCALAPPDATA%\ms-playwright`, 프로젝트의 `.release-verification`·`.release-tools`·`.playwright-mcp`·`.vite`·`logs`. 링크 폴더는 따라가지 않고 파일 크기만 합산한다. 삭제·이동·변경은 하지 않는다.

조사 결과는 Git에서 제외한 `docs/log-cache-survey.md`에 있다.
