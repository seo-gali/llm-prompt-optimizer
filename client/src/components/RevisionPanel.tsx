type Props = {
  feedback: string;
  prompt: string;
  teacherModel: string;
  hasRevision: boolean;
  canRevise: boolean;
  busy: boolean;
  onFeedback: (value: string) => void;
  onPrompt: (value: string) => void;
  onRevise: () => void;
  onRerun: () => void;
};

export default function RevisionPanel(props: Props) {
  return <section className="panel" aria-labelledby="revision-title">
    <div className="section-heading"><div><p className="eyebrow">TEACHER ON DEMAND</p><h2 id="revision-title">피드백으로 프롬프트 수정</h2></div><span className="badge">OpenAI</span></div>
    <label htmlFor="feedback">문제점과 수정 방향</label>
    <textarea id="feedback" rows={4} maxLength={4000} disabled={props.busy} value={props.feedback} placeholder="결과에서 아쉬웠던 점과 원하는 변경을 구체적으로 적어 주세요." onChange={(event) => props.onFeedback(event.target.value)} />
    <p className="hint">{props.feedback.trim().length.toLocaleString()} / 4,000자</p>
    <div className="cost-note">이 버튼을 누르면 현재 프롬프트·Student 모델명·직전 응답·피드백이 OpenAI로 전송되며 API 비용이 발생할 수 있습니다.</div>
    {!props.canRevise && <p className="error-inline">Student 결과가 16,000자를 초과하여 Teacher에 전달할 수 없습니다. 더 짧은 응답을 요청해 주세요.</p>}
    <button type="button" disabled={props.busy || !props.feedback.trim() || !props.canRevise || !props.prompt.trim() || props.prompt.trim().length > 8000} onClick={props.onRevise}>Teacher에 수정 요청</button>
    {props.hasRevision && <div className="editor">
      <div className="editor-heading"><h3>수정 프롬프트 검토</h3><span className="hint">{props.teacherModel}</span></div>
      <p className="hint">내용을 확인하고 편집한 뒤 재실행하세요. 품질은 직접 비교해 판단하세요.</p>
      <label htmlFor="revised-prompt">현재 편집 프롬프트</label>
      <textarea id="revised-prompt" rows={10} value={props.prompt} maxLength={8000} disabled={props.busy} onChange={(event) => props.onPrompt(event.target.value)} />
      <div className="field-footer"><span className="hint">{props.prompt.trim().length.toLocaleString()} / 8,000자</span><button type="button" disabled={props.busy || !props.prompt.trim()} onClick={props.onRerun}>같은 Student로 재실행</button></div>
    </div>}
  </section>;
}
