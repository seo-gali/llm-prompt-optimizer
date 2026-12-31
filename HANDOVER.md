# 인수인계 (코드를 이어받는 AI용)

갱신 2026-12-31. 브랜치는 `main` 하나다. 최신 커밋과 push 여부는 `git status --short --branch`와 `git log -5`로 확인한다.

ChatGPT 대화로 프롬프트를 개선할 때는 [CHATGPT-HANDOFF.md](CHATGPT-HANDOFF.md)를 쓴다.

## 지금 상태

앱의 한 바퀴가 모두 동작한다. 하위 모델 실행 → 직접 평가 → 요청문 복사 → 상위 모델에 붙여넣기 → 고친 프롬프트로 재실행 → 비교 → 확정과 복사.

- 마지막 기능 커밋은 `42f4d12`다. `main`에 push했고 공개 소개 페이지의 파일이 커밋 원본과 같은 것을 확인했다.
- 만들다 만 기능은 없다. 다음에 할 일은 7절에 적었다.

## 1. 먼저 읽을 것

`AGENTS.md`와 사용자 전역 지침이 기준이다. 자주 걸리는 규칙만 옮긴다.

- 한국어로 답한다. 패키지는 `node scripts/pnpm.mjs`로만 다룬다.
- 새 테스트는 E2E로만 쓴다. 같은 검증은 최대 3번 돌리고, 더 필요하면 승인을 받는다.
- 해시 기록을 통과용으로 덮어쓰지 않는다.
- 스크린샷 확인은 `screen-check` 에이전트에 맡긴다.
- 커밋, push, 배포는 요청받은 때만 한다. **PR은 만들지도 제안하지도 않는다.** `main`에 push하면 공개 소개 페이지도 바뀐다.

## 2. 현재 구조

| 위치 | 역할 |
|---|---|
| `client/src/App.tsx` | 프롬프트, 결과, 평가 상태와 실행 흐름. 프롬프트 상태는 하나 |
| `client/src/components/PromptPanel.tsx` | 프롬프트 입력, 모델 선택, 실행과 재실행. `new`, `locked`, `edit` 세 상태. `edit`에서는 요청문 복사가 맨 위 |
| `client/src/components/TeacherRequest.tsx` | 결과에서 아쉬운 점(선택)과 요청문 복사 |
| `client/src/revision-text.ts` | 상위 모델에 붙여넣는 요청문의 지침과 데이터 |
| `client/src/components/ResultComparison.tsx`, `StudentRunCard.tsx` | 직전·재실행 결과 비교, 진행 4단계 |
| `client/src/components/ConfirmNewTask.tsx`, `WorkspaceHeader.tsx` | 새 작업 확인창, 작업 단계 표시 |
| `client/src/hooks/` | 모델 목록, Student 실행 |
| `client/src/styles.css` | 색, 간격, 모서리 토큰과 앱 전체 스타일 |
| `client/public/fonts/` | Pretendard와 라이선스. 앱과 소개 페이지가 함께 사용 |
| `server/src/app.ts`, `local-server.ts` | API, 정적 화면과 창 연결 추적 |
| `server/src/services/` | Ollama 연동과 모델 검증 |
| `server/src/resource-integrity.ts`, `resource-hashes.json` | 의존성·모델 해시 검증과 기준 기록 |
| `index.html`, `404.html`, `assets/` | GitHub Pages 소개 페이지 |

## 3. 화면에서 지키는 것

- 화면마다 채워진 버튼은 하나다. 1280×720 첫 화면 안에 보여야 하며 `tests/browser-e2e.js`가 검사한다.
- 주황은 프롬프트와 동작, 초록은 결과와 완료에 쓴다. 밝은 주황 위에는 짙은 갈색 글자를 쓴다. 흰 글자는 대비가 모자란다.
- 버튼 높이는 44px로 같다. 라벨이 두 줄로 꺾이면 E2E가 실패한다.
- 입력 오류는 글자 수 자리에 표시한다. 포커스가 빠질 때 문구가 끼어들면 버튼이 밀려 클릭이 사라진다.
- 화면에서는 Student를 "하위 모델", Teacher를 "상위 모델"로 부른다. 코드 이름과 `AGENTS.md`, `docs/plan.md`는 Student와 Teacher를 그대로 쓴다.
- 수정 화면의 채워진 버튼은 프롬프트가 직전 실행과 같으면 요청문 복사, 달라졌으면 하위 모델 재실행이다.
- 입력란은 해결책이 아니라 아쉬운 점을 받는다. 비어 있어도 요청할 수 있고, 원인과 해결은 상위 모델이 찾는다.
- 소개 페이지의 예시 그림은 `qwen2.5-coder:7b`의 실제 결과다. 바꿀 때도 결과를 지어내지 않는다. 고친 프롬프트는 Claude가 작성했다. 다시 찍는 스크립트는 Git에 없는 `.release-verification/example/shots.mjs`다.
- 상위 모델은 사용자가 직접 여는 ChatGPT, Gemini, Claude 같은 서비스다. 앱은 외부로 아무것도 보내지 않는다. 2026-12-31에 사용자 결정으로 OpenAI 연동(서버 경로, SDK, 키 설정)을 모두 뺐다. 이전 코드는 `f985267`에 있다.
- 같은 날 임시 저장과 TXT 다운로드도 뺐다. **프롬프트 복사**는 결과를 확정한 뒤에만 나온다.
- `main`은 본문 바로가기의 이동 대상이라 `tabindex="-1"`을 유지하되 테두리를 그리지 않는다.
- 요청문은 코드 블록으로 답해 달라고 한다. Gemini의 답을 복사할 때 목록 번호가 사라져 하위 모델이 후기 번호를 잘못 센 일이 있었다.
- 용어는 "결과"와 "수정"으로 맞춘다. "답변"이나 "개선 요청"을 새로 쓰지 않는다. `docs/`에는 예전 표현이 일부 남아 있다.

## 4. 실행과 검증

```powershell
Set-Location D:\01_Programming\04_AI\02_LLM\LLM-Prompt-Optimizer
node scripts/pnpm.mjs run env:check
node scripts/pnpm.mjs run verify:all
node scripts/pnpm.mjs run verify:all --student qwen2.5-coder:7b   # 실제 추론 포함
```

마지막 전체 통과는 2026-12-31의 `.release-verification/run-HXeGTP/report.json`이다. 서버 테스트 15건, 빌드, HTTP, 느린 응답, 부하, 모델 검증, 브라우저, 연결 해제, 소개 페이지, `qwen2.5-coder:7b` 실추론이 들어 있다. 이후 코드가 바뀌었으면 다시 돌린다.

- `artifacts/`는 추적하지 않는다. `git:publish`는 전체 변경 파일을 지정해야 하므로 커밋할 파일만 직접 스테이징한다. 스크린샷을 다시 넣으면 `git:check`가 수동 검토하라며 멈춘다.
- 2026-12-31 현재 설치되지 않은 `qwen3.5:4b`, `granite4.2:3b`(공통 기록)와 `qwen3:4b-instruct`(`.model-hashes/`)의 해시 기록이 있어 `resources:verify`는 실패한다. 문서화된 동작이다.
- 브라우저 E2E 끝에서 창 연결 응답을 기다리는 코드를 지우지 않는다. 없으면 `Route is already handled` 오류가 가끔 난다.

## 5. 최근에 바뀐 것

| 커밋 | 내용 |
|---|---|
| `42f4d12` | OpenAI 연동, 임시 저장, TXT 다운로드 삭제. 요청문 복사로 통일, 작업 영역 테두리 제거, 모델 안내 위치 이동 |
| `f985267` | 요청문 복사에서 특정 AI 이름 제거, 상위 모델 지침 보완 |
| `00b12e8` | 하위 모델·상위 모델로 이름 변경, 상위 모델 요청을 수정 화면 맨 위로 이동, 키가 없을 때 요청문 복사, 아쉬운 점만 적고 요청, 안내 예시를 실제 결과로 교체 |
| `f6f91cc` | 입력란 통합, 평가 버튼을 결과 아래로 이동, 주황·초록 색상, Pretendard |
| `9e2180d` | 처음 사용자 QA에서 찾은 문제 수정, 사본 레이어가 붙은 로컬 manifest 허용 (`AGENTS.md` 5절) |
| `b9d2390`, `97acde1` | 모델 digest 사전 확인, 해시 기록 파싱 재사용 |
| `4830267` | 전면 정비. 서버 상한과 오류 처리, 훅 분리, 부하 E2E |

## 6. 전면 정비 때 잰 성능

`aef2778`과 `4830267`을 비교한 값이다. **`f6f91cc`의 화면 개편 뒤에는 다시 재지 않았다.**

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

측정 원본과 스크립트는 2026-12-30에 사용자 요청으로 지워 이 표만 남아 있다. 다시 비교하려면 두 커밋을 새로 재야 한다.

## 7. 다음에 할 일

### 먼저 할 것

**요청문을 실제 상위 모델에 시험한다.** 현재 지침으로 ChatGPT, Gemini, Claude의 답을 확인한 적이 없다. 사용자가 붙여넣고 받은 프롬프트를 보면서 아래를 확인하고, 어긋나면 `client/src/revision-text.ts`의 지침을 고친다.

- 답이 코드 블록 하나로 오고 번호와 줄바꿈이 남는가
- 원래 자료의 사실과 제약이 그대로인가
- 출력 예시에 실제 자료의 완성본이 들어 있지 않은가
- 같은 하위 모델로 여러 번 재실행해도 나아졌는가. 한 번의 결과로 판단하지 않는다.

### 사용자 결정이 필요한 것

- 휴대전화 폭에서 결과가 길면 평가 버튼이 첫 화면 아래에 있다. 하단에 고정할지 정한다.
- 실행 전에 적던 프롬프트는 새로고침하면 경고 없이 사라진다. 지금은 결과가 있을 때만 묻는다.
- 어두운 테마의 소개 페이지에 밝은 테마 예시 화면이 나온다.
- DevTrack의 Pi 에이전트 실험을 이어 갈지 정한다. `granite4.2:3b` 설치가 필요하며 배경은 `CHATGPT-HANDOFF.md`에 있다.

### 확인하지 못한 것

- 스크린리더 청취, Chrome 외 브라우저, 실제 휴대전화.

## 8. Git에 없는 파일

| 위치 | 내용 |
|---|---|
| `.model-hashes/` | 로컬 모델의 해시 기록. 지우지 않는다 (`AGENTS.md` 5절) |
| `docs/` | 기획서, 개요, 구현 지시서, 모델 시험 기록. 2026-12-31에 현재 구조로 갱신했다. 다른 사본이 없다 |
| `.release-verification/run-HXeGTP/` | 마지막 전체 통과 기록 |
| `.release-verification/example/*.mjs` | 소개 그림 촬영(`shots.mjs`), 소개 페이지 캡처(`guide.mjs`), 공개 페이지 대조(`pages.mjs`), 예시 글(`make.mjs`) |
| `artifacts/qa-first-user-20261229/` | 처음 사용자 QA 보고서와 고치지 않은 항목. 캡처는 사용자 요청으로 지웠다. `scripts/common.mjs`는 위 `shots.mjs`와 `guide.mjs`가 불러온다 |
