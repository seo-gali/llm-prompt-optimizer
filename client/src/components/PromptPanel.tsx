import { useState, type ReactNode } from 'react';
import type { ModelId, StudentModel } from '../api';
import Icon from './Icon';
import { usePasteLimit } from './usePasteLimit';

type Props = {
  mode: 'new' | 'locked' | 'edit';
  models: StudentModel[];
  model: ModelId;
  prompt: string;
  busy: boolean;
  loadingModels: boolean;
  modelsFailed: boolean;
  failureShown: boolean;
  runPrimary: boolean;
  onModel: (model: ModelId) => void;
  onPrompt: (prompt: string) => void;
  onRun: () => void;
  onRefresh: () => void;
  request: ReactNode;
  children: ReactNode;
};

export default function PromptPanel(props: Props) {
  const { mode, models, model, prompt, busy, loadingModels } = props;
  const isNew = mode === 'new';
  const hasModels = models.some(item => item.available);
  const [invalid, setInvalid] = useState(false);
  const paste = usePasteLimit(prompt, 8000);
  const help = !isNew ? '모델을 바꾸려면 새 작업을 시작해 주세요.'
    : loadingModels || hasModels || props.failureShown ? ''
    : props.modelsFailed ? 'Ollama를 실행한 뒤 모델 새로고침을 눌러 주세요.'
    : 'Ollama에서 로컬 텍스트 생성 모델을 확인한 뒤 모델 새로고침을 눌러 주세요.';
  const runButton = <button type="button" className={props.runPrimary ? undefined : 'secondary'} onClick={props.onRun}
    disabled={busy || !prompt.trim() || (isNew && (loadingModels || !models.find(item => item.id === model)?.available))}>
    <Icon name="run" />{isNew ? '하위 모델 실행' : '하위 모델 재실행'}</button>;
  return <section className="panel" aria-labelledby="prompt-title">
    {props.request}
    <div className="field-heading">
      <h2 id="prompt-title"><label htmlFor="prompt">프롬프트</label></h2>
      {/* 포커스가 빠질 때 아래 버튼이 밀리면 클릭이 빗나가므로 같은 자리에 표시 */}
      <span id="prompt-note" className={invalid ? 'error-inline' : 'hint'}>{invalid ? '실행할 프롬프트를 입력해 주세요.' : `${prompt.length.toLocaleString()} / 8,000자`}</span>
    </div>
    <textarea id="prompt" value={prompt} maxLength={8000} disabled={busy || mode === 'locked'} required onPaste={paste.onPaste}
      aria-invalid={invalid} aria-describedby="prompt-note"
      onBlur={() => setInvalid(!prompt.trim())} onChange={event => { setInvalid(false); props.onPrompt(event.target.value); }} />
    {paste.notice}
    <div className="model-row">
      <div className="model-field">
        <label htmlFor="student-model">하위 모델</label>
        <select id="student-model" value={model} aria-describedby={help ? 'model-help' : undefined} disabled={busy || !isNew || loadingModels || !hasModels} onChange={event => props.onModel(event.target.value)}>
          {!model && <option value="">{loadingModels ? '모델 확인 중…' : '사용 가능한 모델 없음'}</option>}
          {models.map(({ id, available }) =>
            <option key={id} value={id} disabled={!available}>{id}{available ? '' : ' (해시 확인 불가)'}</option>)}
        </select>
      </div>
      {isNew && <button id="refresh-models" className="secondary" type="button" disabled={busy || loadingModels} onClick={props.onRefresh}><Icon name="refresh" />모델 새로고침</button>}
      {mode === 'edit' && runButton}
    </div>
    {help && <p id="model-help" className="hint">{help}</p>}
    {isNew && <div className="actions run-action">{runButton}</div>}
    {props.children}
  </section>;
}
