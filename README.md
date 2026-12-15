# LLM Prompt Optimizer

로컬 Ollama Student의 응답을 사용자가 평가하고, 필요한 경우에만 OpenAI Teacher에 프롬프트 수정을 요청하는 로컬 웹 애플리케이션.

**상태:** MVP 구현, 빌드, 세 Student 실제 실행 및 모의 E2E 검증 완료. OpenAI 유료 실호출은 수행하지 않았으며 Teacher의 실제 인증·모델 접근·수정 품질은 미검증이다.

## 핵심 흐름

`최초 프롬프트 → 로컬 Student 실행 → 사용자 평가 → (불만족 시) OpenAI Teacher 수정 → 사용자 검토 → 동일 Student 재실행 → 결과 비교`

- Student: `qwen3.5:4b`, `qwen2.5-coder:7b`, 시험용 `granite4.2:3b`
- 임베딩 `qwen3-embedding:0.6b`: 제외
- Teacher: OpenAI API (사용자가 개선 요청한 경우에만 호출)
- 분류: `LLM Tools/LLM-Prompt-Optimizer/`

## 문서

- [`docs/plan.md`](docs/plan.md): 전체 기획·API·아키텍처·완료 기준
- [`docs/project-overview.md`](docs/project-overview.md): 프로젝트 개요
- [`AGENTS.md`](AGENTS.md): Codex 실행 지침
- [`docs/instructions/001-implementation.md`](docs/instructions/001-implementation.md): 구현 지시서
- [`docs/reference/local-models.md`](docs/reference/local-models.md): 로컬 모델 구성 및 검증 상태

## 구현 상태

- pnpm 워크스페이스: React + TypeScript + Vite 클라이언트, Express + TypeScript 서버.
- `GET /api/models`: 로컬 Ollama 설치 목록과 허용 목록을 대조해 모델별 사용 가능 상태를 표시.
- `POST /api/student/run`: Zod 입력 검증, 설치 확인, 독립적인 `/api/chat` 호출. 최초 실행은 Student만 사용한다.
- `POST /api/prompts/revise`: 사용자의 명시적 요청으로만 OpenAI 공식 SDK Responses API를 호출한다. 고정 지침과 네 필드의 사용자 데이터를 분리하며 자동 재시도와 응답 저장을 끈다.
- 사용자 만족/개선 요청, 수정안 편집, 동일 Student 재실행, 직전 결과 비교, 현재 편집 프롬프트 복사·UTF-8 TXT 다운로드.
- 진행 중 중복 요청 차단, 오류 출처 표시, 실패 시 기존 입력·결과·수정안 보존, 새 작업 초기화.
- 데이터는 브라우저 메모리에만 유지한다. 자동 평가·자동 최적화·DB·모델 설치·외부 배포는 제공하지 않는다.

## 실행 방법

Node.js **24.12 이상**, `tar`, 실행 중인 로컬 Ollama가 필요하다. 프로젝트 스크립트가 고정된 pnpm 배포 파일과 설치한 패키지의 해시를 검증한다.

```powershell
node scripts/pnpm.mjs install
ollama list
node scripts/pnpm.mjs run dev
```

개발 화면은 **http://127.0.0.1:5173**, API는 기본 **http://127.0.0.1:3001**이다. `Ctrl+C`로 종료한다. OpenAI 설정 없이 Student를 실행할 수 있다.

Teacher를 사용할 때만 루트 `.env`를 준비하고 서버를 다시 시작한다. 예시 파일의 값을 실제 키와 접근 가능한 모델 ID로 직접 바꾼다.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

| 환경 변수 | 설명 |
|---|---|
| `OPENAI_API_KEY` | 서버 전용 키. 누락 또는 예시값이면 Teacher 요청 시 503 오류 |
| `OPENAI_MODEL` | 사용자가 접근할 수 있는 Teacher 모델 ID. 기본 모델을 임의 선택하지 않음 |
| `OLLAMA_BASE_URL` | 기본 `http://127.0.0.1:11434`. HTTP 루프백 주소만 허용 |
| `PORT` | 기본 `3001`. 개발 프록시도 이 값을 사용 |

`.env`는 Git 및 클라이언트 번들에 포함하지 않는다. Teacher 요청 시 화면에 전송 데이터와 비용 발생 가능성을 표시한다. 키·원본 제공자 오류·요청 헤더를 응답이나 로그에 출력하지 않는다.

빌드한 앱은 Express 하나로 실행할 수 있다.

```powershell
node scripts/pnpm.mjs run build
node scripts/pnpm.mjs start
```

기본 접속 주소는 **http://127.0.0.1:3001**이다. 개발 서버와 동시에 실행하려면 별도 터미널에서 `$env:PORT = '3002'`를 설정한다. 모든 앱 서버는 `127.0.0.1`에 바인딩한다.

수정 후 의존성 검증, 빌드, HTTP 확인, 브라우저 E2E를 한 번에 실행하려면 `node scripts/pnpm.mjs run verify:release`를 사용한다. Chrome 요구사항과 Ollama 실추론 옵션은 [AGENTS.md](AGENTS.md#6-수정-후-검증과-로컬-빌드-실행)에 있다.

## 사용 방법

1. 사용 가능한 Student를 선택하고 최초 프롬프트를 실행한다.
2. 결과에 만족하면 **만족 · 결과 확정**을 누른다. Teacher 호출은 없다.
3. 개선하려면 **개선 요청**을 누르고 문제점과 수정 방향을 작성한다. 이 단계만으로 Teacher를 호출하지 않는다.
4. **Teacher에 수정 요청**을 누르면 OpenAI로 현재 프롬프트·Student 모델명·직전 응답·피드백만 보낸다.
5. 수정안을 검토·편집하고 **같은 Student로 재실행**을 누른다. 수정안 도착만으로 Student를 자동 실행하지 않는다.
6. 직전 결과와 재실행 결과를 비교한다. 현재 편집 프롬프트를 복사하거나 TXT로 다운로드할 수 있다.

모델 변경은 **새 작업**에서 한다. 새 작업이나 새로고침 시 세션 데이터가 사라진다. 프롬프트는 trim 후 1~8000자, 피드백은 1~4000자다. 직전 응답이 16000자를 초과하면 잘라서 전송하지 않고 Teacher 요청을 차단한다. Teacher가 비어 있거나 미완료이거나 8000자를 넘는 수정안을 반환하면 오류로 처리한다.

Ollama 요청별 제한 시간은 120초(설치 조회와 추론 각각), Teacher는 전체 60초, 브라우저는 250초다. 타임아웃·실패 후 재시도는 사용자 동작으로만 수행한다.

## 초기 구현 검증 기록

아래는 pnpm 전환 전의 실행 이력이다. 현재 실행 명령은 위의 실행 방법을 따른다.

| 실행/검증 | 결과 | 실호출 구분 |
|---|---|---|
| `npm install --no-audit --no-fund --fetch-retries=0 --fetch-timeout=30000` | 승인된 패키지 103개 설치, 종료 0, lock 생성 | npm 레지스트리 |
| `npm run build` | React 번들·서버 TypeScript 빌드 성공, 종료 0 | 로컬 |
| `npm test` | API·해시·속성 회귀 19개 통과 | 모든 업스트림 모의, 유료 호출 없음 |
| `npm run dev` 및 화면/API HTTP 확인 | Vite·Express 실행, HTTP 200 | 로컬 실행 + 실제 Ollama 모델 조회 |
| `qwen3.5:4b` 브라우저 최초 실행 | `OK` 응답, HTTP 200 | 실제 Ollama |
| `qwen2.5-coder:7b` 브라우저 최초 실행 | Python 덧셈 함수 응답, HTTP 200 | 실제 Ollama |
| `granite4.2:3b` 브라우저 실행 및 같은 모델 재실행 | HTTP 200 및 직전 결과 비교 확인. 합성 초안의 엄격한 출력 형식은 미충족 | Student 실제 Ollama, 수정안만 모의 |
| 최초 실행 및 만족 종료 | 네트워크 기록에서 Teacher 요청 없음 | 실제 브라우저 |
| Teacher 수정 → 편집 → 동일 Student 재실행 → 비교 | 자동 재실행 없이 사용자 버튼으로 성공 | Teacher만 모의, Student는 실제 Ollama |
| `tests/browser-e2e.js` | 전체 흐름, 중복 제출, 오류 시 상태 보존, 복사·TXT, 키보드, 반응형 통과 | 모든 API 모의 |
| `$env:PORT = '3002'` 후 `npm start` | 빌드된 UI와 `/api/models` HTTP 200, 브라우저 런타임 오류 0 | 실제 로컬 빌드 실행 |
| 클라이언트 빌드 산출물 문자열 검사 | `OPENAI_API_KEY`, 테스트 키, OpenAI 접속 주소, Teacher 지침 없음 | 합성 테스트 값·서버 전용 문자열 검사 |

`npm test`는 Node 내장 테스트 러너를 사용한다. 공식 OpenAI SDK의 fetch만 대체하여 Responses 요청 본문, 429·408·401·500, 전체 호출 타임아웃, 자동 재시도 없음, 원본 오류·합성 키 비노출을 확인한다. Ollama 연결 실패·미설치·빈 응답·잘못된 JSON·미완료 응답·타임아웃과 API 입력 경계·중복 Teacher 요청도 검증한다. 실제 비밀 파일을 읽거나 실제 키를 검색하지 않았다.

브라우저 E2E는 Playwright MCP에서 `tests/browser-e2e.js`를 실행해 검증했다. 개발 서버가 기본 대상이며 빌드된 앱을 검증할 때는 테스트의 `origin`만 해당 서버 주소로 바꿨다. 이 파일은 도구가 받는 `async (page) => { ... }` 형식이며 `npm test`에 포함되지 않는다.

모의 E2E에서는 세 모델 최초 실행/만족, 명시적 Teacher 요청, 자동 Student 재실행 없음, 편집한 프롬프트의 같은 모델 재실행, 직전/새 결과, 클립보드, 실제 TXT 다운로드 바이트, Teacher 429·Student 504·모델 조회 503 시 내용 보존을 확인했다. Windows 클립보드의 CRLF 변환은 비교 시 정규화했다. 320·375·768·1440px에서 긴 프롬프트를 포함해 가로 오버플로가 없었고 Tab/Enter로 최초 실행에 접근했다.

### 검증한 불변 조건

아래 증명은 브라우저의 정상 이벤트 경로, 단일 Express 프로세스, 신뢰된 해시 기록, 검사 중 고정된 파일과 환경을 전제로 한다. 속성 테스트는 실제 구현에서 각 조건의 대표값과 경계값을 대조한다.

| 조건 | 근거 및 검증 |
|---|---|
| 잘못된 입력으로 업스트림 요청을 보낼 수 없다 | 라우트는 `safeParse`가 성공한 값만 넘긴다. 허용 목록 및 `strictObject`로 모델과 필드 집합을 고정한다. 길이는 trim 후 브라우저와 같은 UTF-16 단위로 검사한다. 문자열 종류·패딩·길이와 추가 필드의 조합을 검증했다. |
| Student 추론은 설치·파일 검증·digest 일치 이후에만 발생한다 | 설치 모델이 없으면 404, 원본 검증에 실패하거나 검증된 digest와 다르면 503으로 종료한다. 따라서 `/api/chat` 도달은 세 조건의 논리곱을 필요로 한다. 세 조건의 16개 대표 조합에서 호출 횟수도 확인했다. |
| 설치 파일이 하나라도 추가·삭제·변조되면 실행 검증을 통과할 수 없다 | 기록과 실제 경로의 합집합을 검사하므로 경로 누락·추가나 종류·해시 차이가 있으면 실패한다. 읽기 동시성은 최대 16개이고 파일 내용은 다시 해시한다. 여러 크기에서 파일 집합 변경과 SHA-256 일치를 확인했다. |
| 같은 라우트의 진행 중인 요청이 업스트림에 중복 도달하지 않는다 | 진입 시 `await` 전에 잠금을 잡고 `finally`에서 해제한다. 같은 프로세스와 라우트에서 두 번째 진입은 항상 잠금 상태를 본다. 요청을 여러 개 겹친 뒤 완료 후 다시 호출되는지도 검증했다. |
| Student 경로는 Teacher를 호출하지 않고 Teacher 응답은 Student를 자동 실행하지 않는다 | Student 라우트에는 Ollama 호출만 있다. 브라우저는 개선 요청을 누를 때만 Teacher API를 호출하며 수정안 도착 시 편집 상태만 갱신한다. 재실행은 별도 버튼을 통해 현재 결과의 모델 ID를 사용한다. API 계약과 브라우저 E2E가 이 경로를 점검한다. |
| Teacher 전달 데이터와 오류가 계약을 따른다 | 고정 지침과 네 개의 검증된 입력 필드를 분리한다. SDK의 재시도는 0이고 비정상 응답·타임아웃을 정해진 오류로 변환한다. 업스트림 원본 오류·합성 키를 응답에 내보내지 않는지 검증했다. |

반례를 확인한 항목은 다음과 같다.

- 예전 서버는 Zod의 코드 포인트 개수를 사용했다. 이모지 4,000개와 ASCII 문자 1개는 서버에서 통과했지만 브라우저에서 8,001 UTF-16 단위라 막혔다. 두 경계를 맞췄다.
- Ollama가 내장 배포 manifest 대신 로컬 manifest의 digest를 보고할 수 있다. 이제 두 digest 모두 실제 파일 기록으로 검증한 경우에만 신뢰한다.
- JSON 오류 응답이 `null`이면 프론트가 원래의 오류 메시지를 표시하지 못했다. JSON 값의 모양과 상관없이 안전한 대체 메시지가 나오도록 수정했다.
- 브라우저는 최초 실행 후에만 개선 버튼을 제공하지만 서버는 이전 실행 이력을 보관하지 않는다. 따라서 직접 Teacher API를 호출하는 별도 클라이언트에 대해서는 Student 선행을 보장할 수 없다. 서버 전체에서 두 라우트 사이를 잠그는 동작도 제공하지 않는다.
- 해시 검증 직후 다른 프로세스가 파일을 변경하는 경우까지 정적 증명 범위에 포함되지 않는다. 해시 기록 자체의 신뢰성, Ollama와 OpenAI의 실제 응답 동작, 모델 작업 결과의 품질은 별도의 전제 또는 검증 대상이다.

### 로컬 검증 시간

같은 Windows 환경과 Node.js 24.22.1에서 `performance.now()`로 각 검증 함수를 5회 측정한 중앙값이다. 측정 범위는 파일 검증이며 LLM 추론은 포함하지 않는다.

| 검증 함수 | 변경 전 | 변경 후 |
|---|---:|---:|
| `verifyDependencies()` · 6,617개 항목 | 10,081 ms | 2,675 ms |
| `verifyOllamaModel('granite4.2:3b')` | 2,894 ms | 2,596 ms |

의존성 검증은 이 환경에서 약 3.8배 빨라졌다. Granite 검증은 최종 측정에서 1,881~5,166 ms로 변동했다. 작은 파일은 크기를 제한해 읽고 큰 파일은 스트림으로 해시한다. 모델 검증 우회나 결과 캐시는 사용하지 않는다. 테스트와 생성물을 제외한 비어 있지 않은 코드 줄은 750줄에서 762줄로 바뀌었다. 중복 모듈은 제거했지만 50% 감축이나 전체 앱의 100배 가속은 확인하지 않았다.

## 변경 파일

| 파일/영역 | 내용 |
|---|---|
| `package.json`, `package-lock.json` | npm workspaces, 승인된 고정 의존성, 실행·빌드·테스트 명령 |
| `scripts/dev.mjs` | Node 내장 기능으로 개발 서버 동시 실행 |
| `client/package.json`, `client/tsconfig.json`, `client/vite.config.ts`, `client/index.html` | 클라이언트 구성 및 로컬 API 프록시 |
| `client/src/App.tsx`, `main.tsx`, `styles.css` | 메모리 세션, 사용자 동작, 접근성·반응형 화면 |
| `client/src/api/{request,models,student,prompts}.ts` | 세 API 클라이언트와 요청 오류 처리 |
| `client/src/components/{StudentForm,StudentResult,RevisionPanel,ResultComparison}.tsx` | 입력·결과·수정안·비교 |
| `server/package.json`, `server/tsconfig.json` | 서버 실행 및 빌드 구성 |
| `server/src/{app,index,config,errors}.ts`, `schemas/requests.ts` | 세 API, 서버 설정·입력·출처 검증, 정형 오류 |
| `server/src/services/{ollama-client,openai-client,prompt-reviser}.ts` | Student·Teacher 호출과 고정 수정 지침 |
| `server/test/api.test.ts`, `tests/browser-e2e.js` | API/SDK 모의 테스트와 브라우저 E2E |
| `.gitignore`, `README.md`, `docs/reference/local-models.md` | 생성물 제외, 실제 실행 방법과 검증 기록 |

## 외부 실행 리소스 무결성

`resource-hashes.json`은 pnpm 잠금 파일과 워크스페이스 설정, 패키지 배포본의 출처·버전·integrity, 설치 파일, Student 모델 원본, pnpm 배포 파일과 E2E용 Chrome 런타임 파일의 해시를 기록한다.

```powershell
node scripts/pnpm.mjs run resources:verify
```

이 명령은 설치 파일과 허용된 모델 원본을 다시 읽어 해시를 대조한다. 기록 누락·파일 추가/삭제·내용 변경·lock 변경·플랫폼 차이·범위 밖 심볼릭 링크는 검증 실패로 처리한다. 실행 중인 Ollama API가 없어도 로컬 원본 검증은 가능하다. 모델 저장소는 기존 `OLLAMA_MODELS` 환경 변수 또는 사용자 홈의 `.ollama/models`를 사용한다.

개발 서버, 각 workspace의 빌드·개발 명령, 테스트, 서버 진입점에 의존성 검증을 연결했다. 서버는 검증이 통과한 뒤에만 Express·Zod·OpenAI SDK를 불러온다. Student 요청마다 해당 모델의 원본 파일을 검증하고, Ollama `/api/tags`의 digest가 검증한 manifest와 일치하는 경우에만 `/api/chat`을 호출한다. 로컬 manifest에 배포 manifest가 포함되어 있으면 그 blob의 검증된 digest를 대조한다. 실패하면 503 오류로 추론을 차단한다. Vite의 로컬 생성 캐시는 외부 의존성 디렉터리를 변경하지 않도록 `client/.vite`로 분리하고 설정 파일도 Node의 native loader로 읽는다.

`scripts/resources.mjs`는 Node 내장 기능으로 기록과 실제 파일을 대조한다. 기준 갱신은 출처와 변경 내용을 검토한 뒤 수동으로 관리한다. `node scripts/pnpm.mjs install`은 잠금 파일을 고정하고 패키지 설치 스크립트를 비활성화한 뒤 설치 파일을 다시 대조한다.

해시 검증 최초 도입 때 오프라인 재설치, `npm run resources:record`, `npm run resources:verify`, `npm test`(15/15), `npm run build` 모두 종료 0을 확인했다. Ollama API 미실행에 대한 앱 API 응답은 503이었다. 설치 파일 변조 검증에는 임시 fixture를 사용했다. Granite 추가 후에는 세 모델의 원본과 API digest 일치 및 테스트 16/16을 확인했다.

이번 변경 파일은 `resource-hashes.json`, `scripts/resources.mjs`, `server/src/resource-integrity.ts`, `server/test/resource-integrity.test.ts`를 추가하고, 루트·client·server의 `package.json`, `scripts/dev.mjs`, `client/vite.config.ts`, `server/src/{index,app}.ts`, `server/src/services/ollama-client.ts`, `server/test/api.test.ts`, `.gitignore`, `AGENTS.md`, `README.md`를 수정했다. 삭제 파일은 없다.

해시 기록은 현재 검증한 설치 상태의 기준이다. 해시 일치가 게시자의 신원이나 코드의 안전성을 증명하지는 않는다. 모델 전체 바이트를 매번 읽으므로 추론 전 검증 시간이 추가된다. 이번 작업 시 Ollama API는 실행 중이 아니어서 실제 추론은 다시 호출하지 않았으며, API digest 불일치 차단은 모의 테스트로 확인했다. 유료 OpenAI 호출은 없다.

기존 코드·문서 삭제는 없다. `.env.example`, 기획서, 구현 지시서는 유지했다. 시작 시 `.git`이 없는 디렉터리였으므로 Git diff나 커밋 검증은 수행하지 않았다.

## 미검증·제약

- **OpenAI 유료 실호출 0회.** 실제 API 인증, 설정할 Teacher 모델의 접근 가능 여부, 실제 수정안 품질과 비용은 별도 승인 후 확인해야 한다. 정상 응답·오류 정책은 모의 검증 결과다.
- Student의 정확도·최적화 효과·메모리 요구량을 측정하지 않았다. 실제 재실행에서도 마크다운을 제거하라는 지시를 따르지 않은 응답이 있었으며, 프롬프트 수정이 품질 개선을 보장하지 않는다.
- `ollama list`가 목록과 함께 `mlx_compile_cache_new_` 경고를 출력했다. 두 모델의 HTTP 추론은 성공했다.
- 브라우저 검증은 제공된 Chromium/Playwright 환경에서 수행했다. 다른 브라우저와 대규모 입력의 실제 장시간 추론은 검증하지 않았다.
