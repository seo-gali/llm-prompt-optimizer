# LLM Prompt Optimizer — ChatGPT 작업 인수인계

작성일 2026-12-18 (한국 시간)

## 1. ChatGPT에게 전달할 요청

나는 Windows PC에서 로컬 LLM을 실제로 실행하면서 프롬프트를 개선하는 프로젝트를 개발하고 있다. 이 문서의 완료 이력과 미해결 작업을 바탕으로 나와 함께 다음 작업을 진행해 줘.

- 한국어로 답변하고, 실제 실행 결과를 근거로 다음 단계와 필요한 판단을 제시해 줘.
- 내 PC에서 실행할 명령은 PowerShell 기준으로 알려 줘. 직접 실행할 수 있는 도구가 연결되어 있다면 승인된 범위에서 실행해 줘.
- 코드를 직접 고칠 수 있는 환경이 없으면 필요한 파일이나 실행 결과만 나에게 요청해 줘. 로컬 파일을 읽거나 명령을 실행했다고 추정하지 말아 줘.
- 최초 Student 실행 후 내가 본 결과와 기대 결과를 전달하면, 그 차이를 분석해 프롬프트 수정안을 제안해 줘. 개선 여부는 내가 직접 판단한다.
- 유료 OpenAI API 호출은 내 별도 승인 전까지 금지한다. 이 ChatGPT 대화에서 프롬프트 수정안을 만드는 방식으로 우선 진행한다.
- 첫 단계로 6절의 로컬 실행 환경을 점검하고, 이전 검증에서 막혔던 Student 실행부터 확인해 줘. 한 번에 실행할 수 있는 명령과 예상 확인 항목을 알려 주고 결과를 받은 뒤 계속 진행해 줘.

## 2. 프로젝트 목적과 실제 사용 사례

프로젝트 경로는 `D:\01_Programming\04_AI\02_LLM\LLM-Prompt-Optimizer`이다.

목표는 하위 LLM(Student)이 사용자 지시를 제대로 수행할 수 있도록 실제 응답을 확인한 뒤 프롬프트를 개선하는 것이다. 현재 MVP는 로컬 웹 애플리케이션이며 아래 순서로 동작한다.

1. 사용자가 최초 프롬프트와 로컬 Ollama Student 모델을 선택한다.
2. Student를 실행하고 사용자가 결과를 직접 평가한다.
3. 부족한 점이 있으면 Teacher에게 프롬프트 수정을 요청한다.
4. 사용자가 수정안을 검토하고 동일 Student로 다시 실행한다.
5. 직전 결과와 새 결과를 비교해 추가 개선 또는 종료를 결정한다.

개발의 계기는 DevTrack 프로젝트에서 Pi 에이전트에 연결한 `granite4.2:3b` 모델이 다단계 작업을 끝까지 수행하지 못한 경험이다. 사용자는 실제 모델이 작업을 수행하는 과정을 직접 확인하고 싶어 한다. 원래의 작업 요청을 임의로 짧은 문서 편집이나 단순 질의응답으로 바꾸면 실험 목적을 충족하지 못한다.

### DevTrack 실험에 사용한 원래 프롬프트

```text
AGENTS.md와 .codex/instructions/local-drafts.md를 먼저 읽고, '로컬 자료 추가' 절차에 따라 drafts.json 전체를 처리해.

기존 노트와 원문을 보존해 하단에만 추가하고, 모든 검증을 통과한 뒤 지침에 따라 drafts.json을 삭제해.

이번에 반영한 기술 노트·필요한 README·첨부 이미지만 commit·push하고 결과를 보고해.
```

DevTrack 경로는 `D:\01_Programming\97_DevTrack`이다. 위 프롬프트는 실험 기준 원문이며 실제 저장소의 변경, 초안 삭제 및 원격 push는 해당 작업에 대한 사용자의 명시적 승인 범위에서 수행해야 한다.

## 3. 확정된 MVP 범위와 기술 구성

| 구분 | 현재 설계 |
|---|---|
| 프론트엔드 | React, TypeScript, Vite |
| 백엔드 | Node.js, Express, TypeScript, Zod |
| Student | 로컬 Ollama HTTP API (`/api/tags`, `/api/chat`) |
| 허용 Student | `qwen3.5:4b`, `qwen2.5-coder:7b`, 시험용 `granite4.2:3b` |
| Teacher | OpenAI 공식 SDK Responses API. 사용자의 명시적 수정 요청 시 호출 |
| 저장 | 브라우저 메모리 상태 |
| 결과 | Student 응답, 수정된 프롬프트, 직전·현재 결과 비교, 복사 및 UTF-8 TXT 다운로드 |
| 로컬 접속 | 개발 UI `http://127.0.0.1:5173`, 빌드본·API `http://127.0.0.1:3001` |

현재 제외 범위는 자동 평가·자동 최적화·자동 재실행, 다중 Student 동시 실행, 모델 다운로드, 임베딩/RAG, 로그인·DB·영속 이력, 외부 공개 배포이다. `qwen3-embedding:0.6b`는 Student 허용 목록에서 제외한다.

기존 프로젝트는 Student에게 프롬프트를 보내고 텍스트 응답을 받는다. 파일 편집, 셸 실행, Git 작업 등 Pi 도구를 실행하는 에이전트 기능은 현재 웹 앱에 연결되어 있지 않다. DevTrack의 실제 작업 수행 능력을 검증하려면 별도의 Pi 실험이 필요하다. Pi 통합 또는 ChatGPT 수동 수정안 입력 기능을 제품에 추가할지는 사용자와 기획을 확정한 뒤 결정한다.

### 주요 API 및 코드 위치

| 위치 | 역할 |
|---|---|
| `client/src/App.tsx`, `client/src/components/` | 사용자 평가, 프롬프트 수정안, 비교, 실행 상태 |
| `client/src/api.ts` | 서버 API 요청 |
| `server/src/app.ts`, `server/src/schemas/requests.ts` | API 계약과 요청 검증 |
| `server/src/services/ollama-client.ts` | 모델 조회 및 Student 추론 |
| `server/src/services/openai-client.ts`, `prompt-reviser.ts` | Teacher 호출 및 고정 수정 지침 |
| `server/src/resource-integrity.ts`, `resource-hashes.json` | 의존성·모델 원본의 무결성 검증 및 기준 기록 |
| `scripts/pnpm.mjs`, `build.mjs`, `dev.mjs`, `resources.mjs` | 허용된 실행 진입점, 설치·빌드·개발·해시 검증 |
| `scripts/verify-release.mjs`, `tests/browser-e2e.js` | 반복 가능한 로컬 빌드·E2E·선택적 실제 Student 검증 |

API 계약은 `GET /api/models`, `POST /api/student/run`, `POST /api/prompts/revise` 세 가지이며 세부 필드와 오류는 `docs/plan.md`에 있다.

## 4. 지금까지 완료한 작업과 검증 증거

MVP 소스 구현 및 로컬 실행, 사용자의 만족/개선 분기, Teacher 호출 경로, 수정안 편집, 같은 Student 재실행, 비교, 복사·다운로드, 오류·반응형 화면을 구현했다. 외부 리소스 해시 검증, pnpm 전환, 의존성 설치 및 로컬 릴리스 검증 스크립트도 구현되어 있다.

| 검증 항목 | 마지막 확인된 결과 |
|---|---|
| 초기 구현 시 세 Student | 실제 Ollama 추론 성공 이력 있음. 현재 설치 상태와 구분 |
| 초기 회귀 테스트 | 기존 API·해시·속성 검사 19개 통과 기록. pnpm 전환 이후 이 전체 테스트는 재실행하지 않은 상태 |
| 2026-12-06 릴리스 검증 | PASS. 빌드 성공, `/` 및 `/api/models` HTTP 200, 브라우저 모의 E2E 통과 |
| 모의 브라우저 E2E | Student 6회·Teacher 2회 모의 요청. 최초/만족 경로 Teacher 0회, 명시적 수정, 중복 차단, 편집, 비교, 복사·TXT, 오류 보존, 반응형 확인 |
| 2026-12-06 Granite 실추론 옵션 | FAIL. 당시 접근한 Ollama에 `granite4.2:3b`가 없어 모델 확인 단계에서 중단. 같은 실행의 빌드와 모의 E2E는 PASS |
| 의존성·빌드 무결성 | pnpm 전환 시 설치 파일 6,708개 및 빌드 산출물 12개 해시 확인 |
| OpenAI 유료 실호출 | 0회. 실제 인증·모델 접근·비용·수정 품질은 아직 미검증 |

상세 증거는 프로젝트의 다음 JSON 파일에 있다.

- `.release-verification/run-dFKdyQ/report.json` — 빌드 및 모의 E2E PASS, 산출물 SHA-256.
- `.release-verification/run-hAGegP/report.json` — 동일 검증 PASS, 실제 Granite 모델 누락 FAIL.

DevTrack 관련 이전 실험에서도 실제 Granite 텍스트 응답과 수정 후 재실행은 확인했으나, 원문 줄바꿈이나 태그 형식 등 일부 요구를 충족하지 못했다. 응답 성공과 실제 저장소 작업 완료 여부를 구분해서 평가한다. 품질 향상이나 100배 가속, 전체 코드 50% 감축, 전체 불변 조건의 형식적 증명이 달성되었다는 증거는 없다. 이전 성능 측정은 의존성 해시 검증의 약 3.8배 개선에 한정된다.

### 2026-12-18 현황 확인

- 현재 확인한 Node.js 버전은 `v26.15.0`이다. 릴리스 PASS 기록 당시 버전은 `v24.22.1`이었다.
- `ollama.exe` 명령 경로는 존재하지만 기본 `http://127.0.0.1:11434/api/tags` 조회는 연결 실패했다. 현재 Ollama 실행 여부와 모델 설치 상태는 재확인해야 한다.
- Git 상태는 `main` 브랜치, 마지막 커밋 `c254397`이며 조회 시 추적 파일은 `README.md`였다. 구현 파일 다수가 미추적이고 `docs/`는 현재 `.gitignore`의 제외 대상이다. 저장소 상태를 확인하고 사용자 작업물을 보존한다. 커밋·push·ignore 정책 변경에는 별도 작업 지시가 필요하다.
- 이번 인수인계 작성 과정에서는 실행 환경 일부와 기존 증거를 조회했다. 빌드나 E2E를 새로 실행한 기록은 없다.

## 5. 변경하거나 검증할 때 지켜야 할 제약

- 현재 사용자 지시와 `AGENTS.md`, `docs/plan.md`, `docs/instructions/001-implementation.md`를 확인한다. 기획 문서의 초기 상태 문구보다 실제 코드 및 실행 증거를 기준으로 현황을 판단한다.
- Student 최초 실행 및 만족 종료 시 Teacher 호출은 0회여야 한다. Teacher 수정안 이후에는 사용자 확인을 거쳐 동일 Student로 재실행한다. 사용자가 직접 품질을 평가한다.
- Teacher에는 현재 프롬프트, 모델 ID, 직전 결과, 사용자 피드백만 전달한다. 고정 지침과 사용자 입력은 분리한다. 유료 호출은 별도 승인 후 진행한다.
- `.env` 및 API 키는 서버에만 유지한다. ChatGPT에 키, 자격 증명, 민감한 원문 또는 관련 없는 프로젝트 데이터를 전달하지 않는다. Ollama URL은 서버의 루프백 설정을 사용한다.
- JS/TS 패키지 작업은 `node scripts/pnpm.mjs` 진입점을 사용한다. 외부 패키지·스크립트·모델·문서 등의 수신 시 원본 SHA-256 이상, 출처·버전/수신 시점·경로를 기록하고 사용 전 재검증한다. 해시 불일치 시 원인과 출처를 확인하며 기존 해시를 자동으로 갱신하지 않는다.
- 신규 테스트는 E2E로 작성한다. 기존 필수 테스트·빌드·타입 검사를 유지하고, 검증 실패는 원인 수정 후 재실행한다. 동일 검증이 총 3회 실패하면 중단해 원인을 보고한다.
- 요청 범위 안에서만 변경·삭제·설치·외부 전송·Git 작업을 수행한다. 작업 중 생성한 임시 파일은 완료 후 정리하고 재현 가능한 검증 증거는 보존한다.

## 6. 다음 진행 작업과 실행 순서

### 1단계 — 로컬 Ollama와 허용 Student 복구

지금 바로 이어서 수행할 작업이다. 아래 명령을 Windows PowerShell에서 실행하고 출력된 버전과 모델 목록, 오류를 공유한다.

```powershell
Set-Location -LiteralPath 'D:\01_Programming\04_AI\02_LLM\LLM-Prompt-Optimizer'
node --version
ollama list
Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 5
```

연결되지 않으면 로컬 Ollama 앱/서비스 실행 상태와 포트를 확인한다. 실제 모델 목록에서 허용 Student의 존재 여부를 확인한다. 모델이 누락됐다면 해시 기록과 설치 경로부터 점검하고, 신규 다운로드나 기준 갱신이 필요한 경우 사용자의 결정과 프로젝트 해시 검증 절차에 따른다. 다른 모델을 허용 목록에 임의로 추가하지 않는다.

### 2단계 — 현재 환경에서 로컬 빌드와 실제 Student 확인

Node.js 24.12 이상 및 `tar`가 필요하다. 설치 파일이나 의존성이 변경됐으면 고정된 해시를 쓰는 설치 진입점으로 복구한다. 모든 패키지가 로컬 저장소에 있을 때만 오프라인 옵션을 사용한다.

```powershell
node scripts/pnpm.mjs install --offline
```

정상적인 설치 상태라면 곧바로 검증을 실행할 수 있다. Granite의 설치와 원본 해시를 확인했다면 다음 명령을 사용한다.

```powershell
node scripts/pnpm.mjs run verify:release --student granite4.2:3b
```

Granite 대신 설치된 다른 허용 모델을 지정할 수 있다. 이 명령은 빌드·로컬 HTTP·모의 브라우저 E2E 후 지정한 Student에 대한 실제 API 추론을 한 번 확인한다. 모든 API 모의 E2E와 별개인 실추론 단계이며 두 단계 모두 유료 OpenAI 호출이 비활성화되어 있다. 실추론을 아직 할 수 없고 현재 빌드만 확인하려면 `node scripts/pnpm.mjs run verify:release`를 사용한다. 전체 모델 원본 점검은 `node scripts/pnpm.mjs run resources:verify`, 기존 회귀 테스트는 `node scripts/pnpm.mjs test`로 실행한다.

브라우저 검증에는 `resource-hashes.json`에 등록된 Chrome 런타임이 필요하다. 같은 바이트의 설치 위치만 바뀌었다면 `PROMPT_OPTIMIZER_CHROME`으로 실행 파일을 지정할 수 있다. Chrome 또는 모델 버전/해시가 바뀌면 출처와 변경 내용을 검토한다.

검증 결과는 `.release-verification/run-*/report.json`의 `status`, `steps`, `calls`와 실제 종료 코드로 판단한다. 과거 PASS를 현재 실행의 PASS로 재사용하지 않는다.

### 3단계 — 사용자와 ChatGPT가 직접 최적화 반복 수행

빌드본을 실행하고 사용자 PC에서 브라우저로 확인한다.

```powershell
node scripts/pnpm.mjs start
```

브라우저 주소는 `http://127.0.0.1:3001`이다. 코드 수정 중에는 `node scripts/pnpm.mjs run dev`를 이용한다. 서버를 종료할 때는 실행한 터미널의 `Ctrl+C`를 사용한다.

1. 동일한 Student 모델을 선택하고 사용자 원본 프롬프트를 실행한다.
2. 최초 프롬프트와 실제 출력, 실패 원인 또는 기대 결과를 ChatGPT 대화에 전달한다. 필요한 범위의 데이터만 공유한다.
3. ChatGPT는 원래 목적·제약을 유지하면서 실패 원인을 해결할 수 있는 수정 프롬프트를 작성한다. 실제 결과에 대한 평가와 적용 여부는 사용자가 결정한다.
4. 현재 앱은 OpenAI Teacher 응답이 도착해야 동일 세션의 수정 편집기와 재실행 버튼을 열어 준다. API 비용 없이 수동 개선하려면 최초 출력과 모델명을 먼저 저장한 뒤 `새 작업`에서 같은 모델을 선택하고 ChatGPT가 작성한 수정 프롬프트를 붙여넣어 실행한다. 두 실제 출력을 ChatGPT 대화에서 나란히 비교한다.
5. 앱 안에서 ChatGPT 수정안을 바로 붙여넣고 기존 비교 화면을 유지하는 방식이 필요하다면 사용자와 수동 수정안 입력 기능의 범위를 먼저 확정한다. 현재 기능이 지원한다고 보고하거나 모의 Teacher 결과를 실호출로 기록하지 않는다.

반복 평가 때 사용할 양식은 다음과 같다.

```text
Student 모델:
최초 프롬프트:
최초 실제 결과:
기대 결과와 실패 지점:
ChatGPT 수정 프롬프트:
동일 Student의 재실행 실제 결과:
사용자 판단(만족/추가 개선):
실행 및 검증 증거:
```

### 4단계 — DevTrack의 실제 Pi 에이전트 작업 검증

3단계의 텍스트 응답 개선과 별도로 원래 문제였던 파일 처리 및 Git 작업 완료를 실제 에이전트로 확인할지 사용자와 결정한다. 가능하면 검증용 복제본과 테스트용 로컬 원격 저장소에서 동일한 입력으로 반복한다. 사용자 요청에 따른 실제 저장소 작업은 승인된 범위에서만 진행한다.

- 사용자와 합의한 Ollama 기반 Pi 모델, 원래 요청 문구, `AGENTS.md`, `.codex/instructions/local-drafts.md`, 테스트 초안과 초기 Git 상태를 기록한다.
- Pi에 원래 요청을 그대로 보내고 모델의 실제 도구 실행·오류·종료 상태를 확인한다. 필요한 경우 Pi의 모델명, 컨텍스트 설정 및 실패 지점을 확인한다. 과거에는 16,384토큰 컨텍스트에서 길이 초과 및 실행 중단 사례가 있었다.
- 초안 전체가 반영됐는지, 기존 노트와 원문이 보존됐는지, 하단에만 추가됐는지, 검증 후 삭제됐는지, 허용 파일만 커밋됐는지, 의도한 원격에 push가 완료됐는지 실제 파일·Git 상태로 판단한다.
- 실제 Pi 작업을 Codex가 대신 수행하거나 Student의 완료 보고 문장만 보고 성공을 선언하면 에이전트 수행 검증은 완료되지 않는다. 실패 증거를 바탕으로 ChatGPT에서 프롬프트를 개선하고 동일 모델·동등한 초기 상태로 재실험한다.

## 7. 참고할 프로젝트 파일

ChatGPT에 파일을 함께 넘길 수 있다면 우선 아래 문서와 필요한 검증 기록만 공유한다. 소스 수정이 필요해지면 관련 파일을 추가로 제공한다.

- `AGENTS.md` — 실행 정책, 리소스 해시, 검증 순서.
- `docs/plan.md` — 통합 기획, API 계약, MVP 완료 기준.
- `docs/instructions/001-implementation.md` — 구현·검증 지시서.
- `README.md` — 실행 방법, 초기 구현 및 성능 검증 기록.
- `docs/reference/local-models.md` — 모델과 기존 실험 결과.
- `docs/architecture-map.html` — 기존 한국어 인터랙티브 아키텍처 지도.
- `.release-verification/run-dFKdyQ/report.json`, `.release-verification/run-hAGegP/report.json` — 직전 릴리스 증거.

ChatGPT가 내 PC에 연결된 실행 도구를 이용할 수 없다면, 이 문서로 맥락을 공유하고 PowerShell 및 브라우저의 실제 결과를 단계별로 전달한다. 다음 진행 상황은 실제 Student 실행, 사용자 평가, 동일 모델 재실행, 비교 또는 에이전트 작업 증거를 기준으로 기록한다.
