import { useState } from 'react';
import Icon from './Icon';
import type { ModelId, StudentModel } from '../api';
import { usePasteLimit } from './usePasteLimit';

type Props = {
  models: StudentModel[];
  model: ModelId;
  prompt: string;
  busy: boolean;
  locked: boolean;
  loadingModels: boolean;
  modelsFailed: boolean;
  onModel: (model: ModelId) => void;
  onPrompt: (prompt: string) => void;
  onRun: () => void;
  onRefresh: () => void;
};

export default function StudentForm(props: Props) {
  const { models, model, prompt, busy, locked, loadingModels } = props;
  const hasModels = models.some(item => item.available);
  const selected = models.find(item => item.id === model);
  const [invalid, setInvalid] = useState(false);
  const paste = usePasteLimit(prompt, 8000);
  return <section className="panel prompt-panel" aria-labelledby="input-title">
    <div className="section-heading"><h2 id="input-title" tabIndex={-1}><Icon name="terminal" />프롬프트 실행</h2><span className="badge">Ollama</span></div>
    <label htmlFor="student-model">Student 모델</label>
    <div className="model-row">
      <select id="student-model" value={model} aria-describedby="model-help" disabled={busy || locked || loadingModels || !hasModels} onChange={(event) => props.onModel(event.target.value)}>
        {!model && <option value="">{loadingModels ? '모델 확인 중…' : '사용 가능한 모델 없음'}</option>}
        {locked && !selected && <option value={model}>{model} (확인 불가)</option>}
        {models.map(({ id, available }) =>
          <option key={id} value={id} disabled={!available}>{id}{available ? '' : ' (해시 확인 불가)'}</option>
        )}
      </select>
      <button id="refresh-models" className="secondary" type="button" disabled={busy || loadingModels} onClick={props.onRefresh}><Icon name="refresh" />모델 새로고침</button>
    </div>
    <p id="model-help" className="hint">{locked ? '모델을 바꾸려면 새 작업을 시작해 주세요.'
      : !loadingModels && props.modelsFailed ? 'Ollama를 실행한 뒤 모델 새로고침을 눌러 주세요.'
      : !loadingModels && !hasModels ? 'Ollama에서 로컬 텍스트 생성 모델을 확인한 뒤 모델 새로고침을 눌러 주세요.'
      : '이 PC에서 파일 검증 후 답변 생성'}</p>
    <label htmlFor="initial-prompt">최초 프롬프트</label>
    <textarea id="initial-prompt" rows={9} value={prompt} maxLength={8000} disabled={busy || locked} required onPaste={paste.onPaste}
      aria-invalid={invalid} aria-describedby={invalid ? 'initial-error initial-count' : 'initial-count'}
      onBlur={() => setInvalid(!prompt.trim())} onChange={(event) => { setInvalid(false); props.onPrompt(event.target.value); }} />
    {paste.notice}
    {invalid && <p id="initial-error" className="error-inline">공백 외에 작업 내용을 입력해 주세요.</p>}
    <div className="field-footer"><span id="initial-count" className="hint">{prompt.length.toLocaleString()} / 8,000자</span>
      {!locked && <button type="button" onClick={props.onRun} disabled={busy || loadingModels || !prompt.trim() || !selected?.available}><Icon name="run" />Student 실행</button>}
    </div>
  </section>;
}
