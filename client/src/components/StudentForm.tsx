import { useState } from 'react';
import type { ModelId, StudentModel } from '../api';

type Props = {
  models: StudentModel[];
  model: ModelId;
  prompt: string;
  busy: boolean;
  locked: boolean;
  loadingModels: boolean;
  onModel: (model: ModelId) => void;
  onPrompt: (prompt: string) => void;
  onRun: () => void;
  onRefresh: () => void;
};

export default function StudentForm(props: Props) {
  const { models, model, prompt, busy, locked, loadingModels } = props;
  const hasModels = models.some(item => item.available);
  const [invalid, setInvalid] = useState(false);
  return <section className="panel" aria-labelledby="input-title">
    <div className="section-heading"><h2 id="input-title">프롬프트 실행</h2><span className="badge">Ollama</span></div>
    <label htmlFor="student-model">Student 모델</label>
    <div className="model-row">
      <select id="student-model" value={model} aria-describedby="model-help" disabled={busy || locked || loadingModels || !hasModels} onChange={(event) => props.onModel(event.target.value)}>
        {!model && <option value="">{loadingModels ? '모델 확인 중…' : '사용 가능한 모델 없음'}</option>}
        {locked && !models.some(item => item.id === model) && <option value={model}>{model} (확인 불가)</option>}
        {models.map(({ id, available }) =>
          <option key={id} value={id} disabled={!available}>{id}{available ? '' : ' (해시 확인 불가)'}</option>
        )}
      </select>
      <button id="refresh-models" className="secondary" type="button" disabled={busy || loadingModels} onClick={props.onRefresh}>모델 새로고침</button>
    </div>
    <p id="model-help" className="hint">{locked ? '모델을 바꾸려면 새 작업을 시작하세요.'
      : !loadingModels && !hasModels ? 'Ollama에서 로컬 텍스트 생성 모델을 확인한 뒤 모델 새로고침을 누르세요.'
      : '이 PC에서 파일을 검증하고 답변을 생성합니다.'}</p>
    <label htmlFor="initial-prompt">최초 프롬프트</label>
    <textarea id="initial-prompt" rows={9} value={prompt} maxLength={8000} disabled={busy || locked} required
      aria-invalid={invalid} aria-describedby={invalid ? 'initial-error initial-count' : 'initial-count'}
      placeholder="회의 메모를 담당자와 기한별로 정리해 줘."
      onBlur={() => setInvalid(!prompt.trim())} onChange={(event) => { setInvalid(false); props.onPrompt(event.target.value); }} />
    {invalid && <p id="initial-error" className="error-inline">공백 외에 작업 내용을 입력하세요.</p>}
    <div className="field-footer"><span id="initial-count" className="hint">{prompt.length.toLocaleString()} / 8,000자</span>
      {!locked && <button type="button" onClick={props.onRun} disabled={busy || loadingModels || !prompt.trim() || !models.some((item) => item.id === model && item.available)}>Student 실행</button>}
    </div>
  </section>;
}
