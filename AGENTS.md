# AGENTS.md — LLM Prompt Optimizer

## 1. 문서 우선순위와 범위

`사용자의 현재 명시적 지시 → docs/plan.md → docs/instructions/ → AGENTS.md → README.md`

- 존재하는 문서만 참조하고 없는 문서를 임의 생성하지 않는다.
- 명시되지 않은 기능·API·DB·프레임워크·화면을 추가하지 않는다.
- 설계 상태와 구현·검증 완료 상태를 구분한다.
- 기획 변경이 필요하면 임의 변경하지 않고 영향과 근거를 보고한다.

## 2. 프로젝트 불변 원칙

- 프로젝트명: **LLM Prompt Optimizer**.
- 목적: **하위 LLM 프롬프트 최적화**.
- 최초 실행은 **로컬 Ollama Student**. Teacher 선행 호출 금지.
- Student는 Ollama가 로컬에 설치된 것으로 보고하고 `completion` 기능을 제공하는 모델에서 선택한다. 모델 이름을 코드에 고정하지 않는다.
- `/api/tags`에 기능 정보가 없으면 `/api/show`에서 확인한다. 임베딩 전용 모델, 원격 모델, 생성 기능을 확인할 수 없는 모델은 제외한다. 실행 시 설치 상태와 기능을 다시 확인한다.
- Teacher: 외부 OpenAI API. 사용자 개선 요청 시에만 호출.
- 결과 평가는 사용자가 직접 수행. 자동 평가·자동 최적화 금지.
- Teacher 수정안은 사용자 확인 후 같은 Student에서 재실행. 자동 재실행 금지.
- 직전·재실행 결과 비교, 현재 프롬프트 복사·TXT 다운로드 제공.

## 3. 구현 원칙

- React + TypeScript + Vite, Node.js + Express + TypeScript, Zod, Ollama HTTP API, OpenAI 공식 SDK.
- API 계약은 `docs/plan.md`를 따른다.
- OpenAI 키는 서버에서만 관리하고 `.env`를 Git에 포함하지 않는다.
- Ollama URL은 서버 설정값으로만 관리; 사용자 입력 URL을 그대로 요청하지 않는다.
- Ollama 및 OpenAI 요청에 타임아웃 적용. Teacher SDK 자동 재시도 비활성화.
- Student의 로컬 모델 검증과 Ollama 응답 대기를 구분한다. Ollama 생성 진행 시 4분의 대기 시간을 갱신한다. 완료된 답변만 반환하고 중지·실패 시 프롬프트와 직전 결과를 유지한다.
- 중복 제출 방지; Teacher 요청은 명시적 사용자 동작으로만 발생.
- Teacher에는 현재 프롬프트, 모델 ID, 직전 결과, 피드백만 전달.
- 사용자 입력을 Teacher 고정 지침과 분리.
- 모델 성능·최적화 효과를 검증 없이 단정하지 않는다.
- JS/TS 패키지는 pnpm으로 관리한다. 설치와 실행은 아래의 해시 검증 진입점을 사용한다.
- 불필요한 가로 스크롤 없는 반응형 화면.
- 코드 주석은 필요한 경우 짧은 명사형으로 작성.
- 외부 공개 배포·원격 저장소 변경·유료 리소스 생성은 별도 지시 필요.

## 4. 검증 및 보고

- 웹 화면 수정 및 배포 전 검수 문구는 **“웹접근성을 준수하는지 전체 검수해주세요.”** 로 한다.
- 키보드만으로 처음부터 끝까지 조작한다. Tab과 Shift+Tab 순서, Enter와 Space 활성화, Escape로 대화상자 닫기, 포커스 표시와 복귀, 오류 후 복구를 확인한다.
- 접근성 트리에서 제목 구조, 컨트롤 이름과 설명, 이미지 대체 텍스트, 단계 변경과 오류 알림을 확인한다. 실제 스크린리더 청취 여부를 별도로 보고한다.
- 작은 화면과 확대 상태에서 가로 넘침과 포커스 가림을 검사한다. 로딩, 빈 상태, 완료, 중지, 실패 전환과 동작 줄이기 설정을 확인한다.
- 작업 전 기존 파일 상태 확인. 로컬 환경은 달라졌을 때, Ollama 모델 상태는 실추론이 필요할 때 확인.
- Student 실행 성공 및 Teacher 미호출 경로 확인.
- 개선 요청에 한해서 Teacher 호출되는지 확인.
- Teacher 수정안 편집 후 동일 Student 재실행 확인.
- 직전 결과 비교, 복사, 다운로드, 오류 처리 E2E 확인.
- 실제 API 접근이 불가능하면 모의 테스트와 실호출 미검증을 명확히 구분.
- 변경 파일, 실행 명령, 검증 결과, 미해결 항목 보고.

## 5. 외부 리소스 해시 기록 및 검증

- 외부에서 받는 리소스(패키지, 스크립트, 실행 파일, 압축 파일, 모델, 문서 등)는 수신 시 원본 바이트의 SHA-256 이상 해시를 계산하고, 출처·버전 또는 수신 시점·대상 경로·해시 알고리즘·해시값을 프로젝트의 검토 가능한 기록에 남긴다.
- 최초 사용을 포함하여 설치·실행·불러오기·참조 전에 실제 리소스의 해시를 다시 계산하고 기록된 값과 일치하는지 반드시 검증한다. 로컬 Student 모델 재실행에는 아래의 검증 결과 재사용 규칙을 적용한다. PowerShell 파일 해시 계산은 `Get-FileHash -LiteralPath <대상 파일> -Algorithm SHA256`을 사용한다.
- 해시 기록이 없거나 값이 불일치하거나 검증할 수 없으면 해당 리소스의 사용을 중단하고 대상·출처·실패 사유를 보고한다. 검증 실패를 통과시키기 위해 기록된 해시를 자동으로 덮어쓰지 않는다.
- 리소스 갱신 시 출처와 변경 내용을 확인한 뒤 새 해시를 기록하고 사용 전에 다시 검증한다. 제공자가 신뢰 가능한 경로로 공개한 해시가 있으면 최초 수신 시에도 대조한다. 해시 일치는 출처의 신뢰성이나 실행 권한을 대신하지 않으며 기존 승인·보안 경계를 유지한다.
- 공통 실행 리소스 기준은 `resource-hashes.json`에 기록한다. 개발·빌드·테스트·서버 시작은 의존성 검증 후 수행한다.
- 화면 글꼴 Pretendard는 `client/public/fonts/`에 라이선스와 함께 두고 `resource-hashes.json`의 `tooling.font`에 기록한다. 빌드와 개발 서버 시작 전에 해시를 대조한다.
- 기존 기록에 없는 모델은 첫 실행 시 로컬 manifest, 모든 blob의 SHA-256과 Ollama digest를 대조한다. 통과한 모델은 `.model-hashes/`에 모델별 JSON으로 출처·ID·시각·경로·해시를 최초 한 번 기록한다. 개인 모델 정보가 담기므로 이 폴더는 Git에서 제외하고 보존한다.
- 기록된 manifest와 설치본이 다르면, 설치본이 기록된 registry manifest에 그 사본 레이어 하나만 덧붙인 형식일 때 허용한다. 사본의 SHA-256은 기록된 manifest 해시와 같아야 하고, 사본 레이어를 뺀 모든 항목이 사본과 일치해야 한다.
- 서버 시작 후 모델별 첫 추론 전에 manifest와 모든 blob의 SHA-256을 기록과 대조한다. 같은 서버에서 재실행할 때는 해시 기록, Ollama digest, manifest 내용과 각 파일의 실제 경로·장치·파일 식별자·크기·수정 시각·상태 변경 시각이 모두 같을 때만 메모리의 검증 결과를 재사용한다. 파일 상태가 바뀌면 전체 SHA-256을 다시 검증한다. 서버 재시작 시 검증 결과는 초기화된다.
- 추론 전마다 Ollama digest를 검증 전후에 확인한다. 원본과 기록이 일치하지 않거나 검증할 수 없으면 추론을 중단한다. 기록 삭제나 덮어쓰기로 검증을 우회하지 않는다. `node scripts/pnpm.mjs run resources:verify`는 캐시를 사용하지 않고 설치된 의존성과 두 위치에 기록된 모델 전체를 검사하므로 미설치 모델이 있으면 실패할 수 있다.

## 6. 수정 후 검증과 로컬 빌드 실행

프로젝트 루트에서 실행한다. Node.js 24.12 이상과 `tar`가 필요하다. 브라우저 E2E는 `resource-hashes.json`에 기록된 Windows x64 Chrome 설치를 사용한다. 같은 바이트를 가진 Chrome 실행 파일이 다른 경로에 있으면 `PROMPT_OPTIMIZER_CHROME`으로 지정한다. 버전 또는 해시가 바뀌면 출처와 변경 내용을 검토해 기록을 갱신한 뒤 실행한다.

1. 최초 설치 또는 의존성 변경 후 `node scripts/pnpm.mjs install`을 실행한다. 로컬 pnpm 저장소에 모든 패키지가 있으면 `node scripts/pnpm.mjs install --offline`을 사용할 수 있다. 설치 스크립트는 고정 pnpm 배포 파일과 잠금 파일·워크스페이스 설정의 해시를 비교하고, 잠금 파일을 고정한 채 패키지 설치 스크립트를 비활성화하여 설치한 다음 실제 파일을 대조한다.
2. 코드 수정 후 `node scripts/pnpm.mjs run verify:release`를 실행한다. 의존성 검증 → 클라이언트·서버 빌드 → 루프백 임시 포트에서 빌드본 기동 → `/`와 `/api/models` 확인 → 모의 API로 브라우저 E2E → 서버·브라우저 종료 순으로 실행한다. 단계가 실패하면 종료 코드는 0이 아니며 `.release-verification/run-*/report.json`에 실패 단계, 검사 결과, 빌드 산출물 SHA-256을 남긴다.
3. 로컬 Ollama에 `completion` 기능을 제공하는 모델이 설치되어 있고 실추론 검증이 필요한 경우 `node scripts/pnpm.mjs run verify:release --student <설치된 모델:태그>`를 실행한다(예: `granite4.2:3b`). 실행 중인 Ollama에서 지정한 모델만 검사하며, 앱의 모델 원본과 API digest 검증을 거친다. 실추론 결과는 모의 E2E와 별도로 기록한다. 자동화에서 OpenAI 유료 API는 호출하지 않는다.
4. 검증된 빌드본을 직접 확인할 때는 `node scripts/pnpm.mjs start`로 실행하고 `http://127.0.0.1:3001`에 접속한다. 코드 수정 중에는 `node scripts/pnpm.mjs run dev`를 사용한다. 이 절차의 실행 대상은 로컬 앱이며 외부 공개 배포와 Git push는 별도 지시가 필요하다.

## 7. 상황별 작업 자동화

프로젝트 루트에서 아래 명령을 실행한다. 매번 8개를 전부 실행할 필요는 없다. 설치 전에는 6절의 설치 절차를 우선한다.

| 상황 | 실행 명령 | 확인할 결과 |
|---|---|---|
| 새 환경에 설치한 뒤, 서버 기동 실패 또는 모델 목록 오류가 있을 때 | `node scripts/pnpm.mjs run env:check` | Node.js, pnpm, Chrome, 의존성, API·Vite 포트, 로컬 Ollama 연결과 사용 가능한 Student 설치 여부. 이미 사용 중인 포트와 Ollama 연결 실패는 종료 코드 1로 표시한다. |
| 설치·실행 시 해시가 다르거나 외부 도구가 업데이트됐을 때 | `node scripts/pnpm.mjs run resources:diff` | 잠금 파일·워크스페이스, pnpm, 설치된 의존성, 기록된 Chrome 및 공통·로컬 모델 파일을 대조한다. 일부 모델만 설치된 경우에도 누락을 보고한다. 차이가 있으면 출처와 버전을 검토한다. |
| 수정 후 회귀 테스트·빌드·E2E를 함께 확인할 때 | `node scripts/pnpm.mjs run verify:all` | 기존 서버 테스트 후 6절의 릴리스 검증을 수행한다. `.release-verification/run-*/tests.tap`과 `report.json`에서 실패 원인을 확인한다. 실추론이 필요하면 같은 명령 끝에 `--student granite4.2:3b`를 붙인다. |
| 커밋 대상을 검토하거나 인수인계 전에 변경 범위를 확인할 때 | `node scripts/pnpm.mjs run git:check` | 현재 브랜치·origin, 변경 및 스테이징 파일, 민감 파일명·토큰 패턴, 공백 오류, 두 pnpm 파일의 LF 규칙과 SHA-256을 확인한다. 원격 HEAD 비교가 필요하면 `--remote`를 붙인다. 패턴 검사 후에도 실제 diff와 새 파일을 검토한다. |
| 사용자가 커밋과 푸시를 요청했고 대상 파일을 확정했을 때 | `node scripts/pnpm.mjs run git:publish "변경 요약" AGENTS.md scripts/report.mjs` | 예시 메시지와 파일을 실제 값으로 바꾼다. 아래 게시 절차를 따른다. |
| pnpm 실행이 비정상 종료되어 임시 폴더가 남았을 때 | `node scripts/pnpm.mjs run clean:temp` | 먼저 후보를 확인한다. 정리할 때 `--apply`를 붙인다. `.release-tools/pnpm-run-*` 중 실행기가 기록한 소유 PID가 종료된 폴더만 지운다. 소유자 미확인 폴더, 배포 파일 캐시, 검증 증거는 보존한다. |
| 작업 결과·실패 단계·미실행 항목을 정리할 때 | `node scripts/pnpm.mjs run report:generate` | 현재 변경 파일(깨끗하면 마지막 커밋 파일)과 가장 최근 종료된 검증 결과를 `.release-verification/report-*/report.md`에 기록한다. |
| 다음 세션이나 ChatGPT에 작업을 넘길 때 | `node scripts/pnpm.mjs run handoff:generate` | 위 결과와 다음 작업 지침을 `.release-verification/handoff-*/handoff.md`에 작성한다. 기존 `CHATGPT-HANDOFF.md`와 함께 읽는다. |

### 실행 순서와 실패 대응

1. 환경이 달라졌을 때 `env:check`를 실행한다. 해시 문제는 `resources:diff`로 조사한다. pnpm 배포 파일 자체의 검증에서 중단되면 Node.js 내장 기능만 사용하는 `node scripts/checks.mjs diff`로 진단한다. 해시 일치를 위해 기준 기록을 자동 갱신하지 않는다. `.gitattributes`에서 `pnpm-lock.yaml`과 `pnpm-workspace.yaml`의 줄바꿈을 LF로 유지한다.
2. 로컬 작업은 수정 → `verify:all` → 필요 시 `report:generate` 순서로 진행한다. 모의 검증은 Ollama가 꺼져 있어도 실행할 수 있다. 실추론은 설치와 무결성이 확인된 모델로 실행한다.
3. 게시할 때는 수정 → `git:check --remote` → 변경 내용 검토 → `git:publish` 순서로 진행한다. 게시 명령에 통합 검증이 포함되어 있어 직전에 `verify:all`을 별도로 실행할 필요가 없다. 인수는 커밋 메시지 뒤에 루트 기준 파일 경로를 하나씩 적는다. 경로 구분자는 `/`를 쓰고 공백이 있으면 따옴표로 묶는다. 삭제·이름 변경 시 이전 경로도 포함한다.
4. 게시 명령은 현재 브랜치와 origin의 동일 브랜치가 같은 커밋에서 시작하고 지정 목록이 전체 변경 파일과 일치할 때 사용한다. 다른 작업이 섞였으면 게시를 중단하고 작업 범위를 분리한다. 검증 후 변경을 다시 확인하고 지정 파일만 커밋·푸시한 뒤 원격 해시를 비교한다. 푸시 실패 시 `git status --short --branch`, `git log -1`, `git ls-remote origin refs/heads/main`으로 확인한다. 다른 브랜치에서는 main을 실제 브랜치명으로 바꾼다. 로컬 커밋이 이미 생성됐으면 원격 상태와 승인 범위를 확인한 뒤 해당 커밋의 푸시만 재시도한다.
5. 임시 폴더가 남으면 `clean:temp`로 확인·정리한다. 결과 보고 또는 인수인계 문서는 실행마다 별도 폴더에 생성한다. 생성 시각과 검증 시각을 구별하고 검증 이후 변경된 내용, 별도 진단 결과와 미검증 항목을 전달 전에 확인한다.

## 8. GitHub Pages 소개 페이지 배포

[공개 소개 페이지](https://seo-gali.github.io/llm-prompt-optimizer/)는 사용 방법과 예시 화면을 보여 준다. 실제 프롬프트 실행에는 로컬 앱과 Ollama가 필요하다. Pages에서는 Express 서버가 실행되지 않는다.

### 게시 설정과 파일 역할

[저장소 설정 → Pages](https://github.com/seo-gali/llm-prompt-optimizer/settings/pages)의 **Build and deployment**에서 **Deploy from a branch → main → /(root)** 를 선택한다. 처음 설정하거나 값을 바꿀 때 **Save**를 누른다. 이미 같은 값이면 다시 저장할 필요가 없다. 여기서는 게시할 폴더까지 선택하며 GitHub가 그 안의 시작 파일을 찾는다.

| 파일 | 역할 |
|---|---|
| [index.html](index.html) | 저장소 루트에 있는 소개 페이지의 시작 파일. HTML, 스타일, 화면 전환 코드가 들어 있다. |
| [assets/](assets/) | 파비콘과 단계별 화면 이미지. 프로젝트 주소 아래에서도 열리도록 `assets/prompt-input.webp`처럼 상대 경로를 쓴다. |
| [client/public/fonts/](client/public/fonts/) | 로컬 앱과 소개 페이지가 함께 쓰는 Pretendard 글꼴과 라이선스. 옮기면 `index.html`과 두 `404.html`의 경로도 고친다. |
| [.nojekyll](.nojekyll) | GitHub Pages에 Jekyll 변환을 건너뛰도록 알리는 빈 파일. Jekyll은 Markdown과 템플릿 등을 HTML로 만드는 도구다. 여기서는 완성된 HTML을 그대로 게시하므로 이 파일을 루트에 0바이트로 유지한다. |
| [client/index.html](client/index.html) | 로컬 React 앱을 시작하는 Vite 파일. 소개 페이지를 수정할 때는 루트의 `index.html`을 편집한다. |

브랜치에서 게시해도 GitHub가 배포를 자동으로 실행하므로 **Actions**에 `pages-build-deployment`가 표시된다. `.nojekyll`을 두어도 이 과정은 유지된다. 현재 소개 페이지에는 별도 빌드가 필요 없어 직접 작성한 워크플로 파일이 없다. [GitHub 게시 방식 안내](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)와 [시작 파일 및 Jekyll 설정](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)을 참고한다.

### 수정부터 공개 확인까지

1. 루트 `index.html`을 브라우저로 열어 그림과 네 단계의 화면 전환을 확인한다. 루트가 게시 대상이므로 `.env`, API 키, 개인 데이터가 담긴 화면이나 로그가 커밋에 포함되지 않도록 검토한다.
2. 사용자가 게시를 요청한 경우에만 7절에 따라 변경 파일을 검토하고 `main`에 푸시한다. 이후 [Actions 실행 목록](https://github.com/seo-gali/llm-prompt-optimizer/actions)에서 해당 커밋을 찾아 `build`와 `deploy`가 모두 성공했는지 확인한다.
3. README 상단의 소개 링크에서 첫 화면과 네 단계 이미지를 확인한다. HTML과 이미지의 HTTP 200 응답을 확인하고 5절에 따라 수신한 파일의 SHA-256을 해당 커밋의 원본과 대조한다. 결과에 커밋, 실행 링크, 공개 주소와 검증 결과를 남긴다.

### 문제별 확인 순서

| 증상 | 확인할 내용 |
|---|---|
| 시작 파일을 선택할 수 없음 | 게시 위치가 `main`의 `/(root)`인지, 해당 커밋의 루트에 소문자 `index.html`이 있는지 확인한다. |
| 페이지가 404로 열림 | 주소에 `/llm-prompt-optimizer/`가 포함됐는지 확인한다. Pages 설정과 해당 커밋의 배포 상태를 차례로 확인한다. |
| `build` 성공 후 `deploy` 시간 초과 | 실패한 단계의 로그와 [GitHub 서비스 상태](https://www.githubstatus.com/)를 확인한다. 더 최신 배포가 성공했으면 이전 실행을 재시도하지 않는다. 재배포가 승인된 경우 최신 대상 실행에서 **Re-run failed jobs**를 선택하고 공개 주소를 다시 확인한다. |
| 그림만 보이지 않음 | 이미지가 커밋에 포함됐는지 확인하고 파일명 대소문자와 상대 경로를 대조한다. `/assets/…`는 프로젝트 경로를 건너뛴다. |
