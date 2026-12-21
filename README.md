# LLM Prompt Optimizer

**[프로젝트 소개와 사용 방법 보기](https://seo-gali.github.io/llm-prompt-optimizer/)**

같은 Ollama 모델로 **프롬프트 수정 전후의 답변을 나란히 비교**하고 마음에 드는 프롬프트를 저장하세요.

![회의 메모를 요약한 답변과 담당자별 할 일·기한·미정 사항으로 정리한 답변을 나란히 보여 주는 비교 화면](assets/prompt-comparison.png)

*실제 앱 화면에 모의 응답을 넣은 예시입니다.*

## 빠른 시작

- Windows x64, Node.js 24.12 이상, `tar`
- 로컬 Ollama에 설치된 지원 모델 1개 이상 — `qwen3.5:4b`, `qwen2.5-coder:7b`, `granite4.2:3b`(시험용)

Ollama를 켜고 프로젝트 루트에서 실행하세요. 첫 실행에는 OpenAI 키가 필요 없습니다.

```powershell
node scripts/pnpm.mjs install
node scripts/pnpm.mjs run dev
```

[앱 열기](http://127.0.0.1:5173) → 모델 선택 → 프롬프트 입력 → **Student 실행**

## 답변 다듬기

```mermaid
flowchart LR
    A["Ollama 답변"] --> B{"직접 평가"}
    B -->|만족| C["프롬프트 복사 · TXT 저장"]
    B -->|개선| D["피드백 작성"]
    D --> E["OpenAI에 수정 요청"]
    E --> F["수정안 검토 · 편집"]
    F --> G["같은 모델로 재실행"]
    G -->|직전 답변과 비교| B
```

**개선 요청**을 누르고 “담당자별 할 일과 기한을 보여 주고, 미정인 사항은 따로 표시해 줘”처럼 원하는 변화를 적으세요.

**Teacher에 수정 요청**을 누를 때만 현재 프롬프트, 모델명, 직전 답변, 피드백이 OpenAI로 전송되며 API 비용이 발생할 수 있습니다. 이 기능을 쓰려면 [설정 예시](.env.example)를 참고해 루트 `.env`에 `OPENAI_API_KEY`와 `OPENAI_MODEL`을 지정하고 서버를 다시 시작하세요.

새 작업을 시작하거나 새로고침하기 전에 원하는 프롬프트를 복사하거나 TXT로 저장하세요.

[빌드와 검증 방법](AGENTS.md#6-수정-후-검증과-로컬-빌드-실행) · [환경 진단과 자동화 명령](AGENTS.md#7-상황별-작업-자동화) · [GitHub Pages 배포와 오류 해결](AGENTS.md#8-github-pages-소개-페이지-배포)
