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
  return <section className="panel" aria-labelledby="input-title">
    <div className="section-heading"><div><p className="eyebrow">LOCAL STUDENT</p><h2 id="input-title">프롬프트 실행</h2></div><span className="badge">Ollama</span></div>
    <label htmlFor="student-model">Student 모델</label>
    <div className="model-row">
      <select id="student-model" value={model} disabled={busy || locked || loadingModels || !hasModels} onChange={(event) => props.onModel(event.target.value)}>
        {!model && <option value="">{loadingModels ? '모델 확인 중…' : '사용 가능한 모델 없음'}</option>}
        {locked && !models.some(item => item.id === model) && <option value={model}>{model} · 확인 불가</option>}
        {models.map(({ id, available }) =>
          <option key={id} value={id} disabled={!available}>{id}{available ? '' : ' · 해시 확인 불가'}</option>
        )}
      </select>
      <button className="secondary" type="button" disabled={busy || loadingModels} onClick={props.onRefresh}>모델 새로고침</button>
    </div>
    <p className="hint">{locked ? '이 작업에서는 같은 Student를 사용합니다. 모델 변경은 새 작업에서 가능합니다.'
      : !loadingModels && !hasModels ? 'Ollama에서 로컬 텍스트 생성 모델을 확인한 뒤 모델 새로고침을 누르세요.'
      : '실행 전 모델 파일을 검증합니다. 새 모델은 처음 실행할 때 해시를 등록합니다.'}</p>
    <label htmlFor="initial-prompt">최초 프롬프트</label>
    <textarea id="initial-prompt" rows={9} value={prompt} maxLength={8000} disabled={busy || locked} placeholder="Student가 수행할 작업과 제약사항을 입력하세요." onChange={(event) => props.onPrompt(event.target.value)} />
    <div className="field-footer"><span className="hint">{prompt.trim().length.toLocaleString()} / 8,000자</span>
      {!locked && <button type="button" onClick={props.onRun} disabled={busy || loadingModels || !prompt.trim() || !models.some((item) => item.id === model && item.available)}>Student 실행</button>}
    </div>
  </section>;
}
