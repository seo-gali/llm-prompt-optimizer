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
- Student: `qwen3.5:4b`, `qwen2.5-coder:7b`, `granite4.2:3b`(사용자 요청에 따른 시험용)만 허용.
- `qwen3-embedding:0.6b`는 임베딩용이므로 Student 실행 제외.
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
- 중복 제출 방지; Teacher 요청은 명시적 사용자 동작으로만 발생.
- Teacher에는 현재 프롬프트, 모델 ID, 직전 결과, 피드백만 전달.
- 사용자 입력을 Teacher 고정 지침과 분리.
- 모델 성능·최적화 효과를 검증 없이 단정하지 않는다.
- JS/TS 패키지는 pnpm으로 관리한다. 설치와 실행은 아래의 해시 검증 진입점을 사용한다.
- 불필요한 가로 스크롤 없는 반응형 화면.
- 코드 주석은 필요한 경우 짧은 명사형으로 작성.
- 외부 공개 배포·원격 저장소 변경·유료 리소스 생성은 별도 지시 필요.

## 4. 검증 및 보고

- 작업 전 로컬 환경·기존 파일·Ollama 모델 상태 확인.
- Student 실행 성공 및 Teacher 미호출 경로 확인.
- 개선 요청에 한해서 Teacher 호출되는지 확인.
- Teacher 수정안 편집 후 동일 Student 재실행 확인.
- 직전 결과 비교, 복사, 다운로드, 오류 처리 E2E 확인.
- 실제 API 접근이 불가능하면 모의 테스트와 실호출 미검증을 명확히 구분.
- 변경 파일, 실행 명령, 검증 결과, 미해결 항목 보고.

## 5. 외부 리소스 해시 기록 및 검증

- 외부에서 받는 리소스(패키지, 스크립트, 실행 파일, 압축 파일, 모델, 문서 등)는 수신 시 원본 바이트의 SHA-256 이상 해시를 계산하고, 출처·버전 또는 수신 시점·대상 경로·해시 알고리즘·해시값을 프로젝트의 검토 가능한 기록에 남긴다.
- 최초 사용을 포함하여 설치·실행·불러오기·참조 전에 실제 리소스의 해시를 다시 계산하고 기록된 값과 일치하는지 반드시 검증한다. PowerShell 파일 해시 계산은 `Get-FileHash -LiteralPath <대상 파일> -Algorithm SHA256`을 사용한다.
- 해시 기록이 없거나 값이 불일치하거나 검증할 수 없으면 해당 리소스의 사용을 중단하고 대상·출처·실패 사유를 보고한다. 검증 실패를 통과시키기 위해 기록된 해시를 자동으로 덮어쓰지 않는다.
- 리소스 갱신 시 출처와 변경 내용을 확인한 뒤 새 해시를 기록하고 사용 전에 다시 검증한다. 제공자가 신뢰 가능한 경로로 공개한 해시가 있으면 최초 수신 시에도 대조한다. 해시 일치는 출처의 신뢰성이나 실행 권한을 대신하지 않으며 기존 승인·보안 경계를 유지한다.
- 이 프로젝트의 외부 실행 리소스 기준은 `resource-hashes.json`에 기록한다. `node scripts/pnpm.mjs run resources:verify`로 의존성 및 모델 원본을 대조한다. 개발·빌드·테스트·서버 시작은 의존성 검증 후 수행하며, Student 추론은 모델 원본과 Ollama API의 모델 digest 검증 후에만 요청한다.

## 6. 수정 후 검증과 로컬 빌드 실행

프로젝트 루트에서 실행한다. Node.js 24.12 이상과 `tar`가 필요하다. 브라우저 E2E는 `resource-hashes.json`에 기록된 Windows x64 Chrome 설치를 사용한다. 같은 바이트를 가진 Chrome 실행 파일이 다른 경로에 있으면 `PROMPT_OPTIMIZER_CHROME`으로 지정한다. 버전 또는 해시가 바뀌면 출처와 변경 내용을 검토해 기록을 갱신한 뒤 실행한다.

1. 최초 설치 또는 의존성 변경 후 `node scripts/pnpm.mjs install`을 실행한다. 로컬 pnpm 저장소에 모든 패키지가 있으면 `node scripts/pnpm.mjs install --offline`을 사용할 수 있다. 설치 스크립트는 고정 pnpm 배포 파일과 잠금 파일·워크스페이스 설정의 해시를 비교하고, 잠금 파일을 고정한 채 패키지 설치 스크립트를 비활성화하여 설치한 다음 실제 파일을 대조한다.
2. 코드 수정 후 `node scripts/pnpm.mjs run verify:release`를 실행한다. 의존성 검증 → 클라이언트·서버 빌드 → 루프백 임시 포트에서 빌드본 기동 → `/`와 `/api/models` 확인 → 모의 API로 브라우저 E2E → 서버·브라우저 종료 순으로 실행한다. 단계가 실패하면 종료 코드는 0이 아니며 `.release-verification/run-*/report.json`에 실패 단계, 검사 결과, 빌드 산출물 SHA-256을 남긴다.
3. 로컬 Ollama에 허용된 모델이 설치되어 있고 실추론 검증이 필요한 경우 `node scripts/pnpm.mjs run verify:release --student granite4.2:3b`를 실행한다. 실행 중인 Ollama에서 지정한 모델만 검사하며, 앱의 모델 원본과 API digest 검증을 거친다. 실추론 결과는 모의 E2E와 별도로 기록한다. 자동화에서 OpenAI 유료 API는 호출하지 않는다.
4. 검증된 빌드본을 직접 확인할 때는 `node scripts/pnpm.mjs start`로 실행하고 `http://127.0.0.1:3001`에 접속한다. 코드 수정 중에는 `node scripts/pnpm.mjs run dev`를 사용한다. 이 절차의 실행 대상은 로컬 앱이며 외부 공개 배포와 Git push는 별도 지시가 필요하다.
