import { useState } from 'react';
import Icon from './Icon';
import { usePasteLimit } from './usePasteLimit';

type Props = {
  feedback: string;
  prompt: string;
  teacherModel: string;
  revising: boolean;
  onStop: () => void;
  canRevise: boolean;
  busy: boolean;
  onFeedback: (value: string) => void;
  onPrompt: (value: string) => void;
  onRevise: () => void;
  onRerun: () => void;
};

export default function RevisionPanel(props: Props) {
  const [blurred, setBlurred] = useState('');
  const noFeedback = blurred === 'feedback' && !props.feedback.trim();
  const feedbackPaste = usePasteLimit(props.feedback, 4000);
  const promptPaste = usePasteLimit(props.prompt, 8000);
  const noRevision = blurred === 'revision' && !props.prompt.trim();
  return <section className="panel" aria-labelledby="revision-title">
    <div className="section-heading"><h2 id="revision-title" tabIndex={-1}><Icon name="edit" />프롬프트 수정</h2><span className="badge">OpenAI</span></div>
    <label htmlFor="feedback">문제점과 수정 방향</label>
    <textarea id="feedback" rows={4} maxLength={4000} disabled={props.busy} value={props.feedback} required
      aria-invalid={noFeedback} aria-describedby="feedback-note cost-note" onPaste={feedbackPaste.onPaste}
      onBlur={() => setBlurred('feedback')} onChange={(event) => { setBlurred(''); props.onFeedback(event.target.value); }} />
    <p id="feedback-note" className={noFeedback ? 'error-inline' : 'hint'}>{noFeedback ? '원하는 변경 내용을 입력해 주세요.' : `${props.feedback.length.toLocaleString()} / 4,000자`}</p>
    {feedbackPaste.notice}
    <div id="cost-note" className="cost-note">수정 요청 시 프롬프트, 모델명, 직전 응답과 피드백이 OpenAI로 전송되며 API 비용이 발생할 수 있습니다.
      {!props.canRevise && <p className="error-inline">응답이 16,000자를 넘었습니다. 더 짧은 응답으로 다시 실행해 주세요.</p>}
    </div>
    <button type="button" aria-describedby="cost-note" disabled={props.busy || !props.feedback.trim() || !props.canRevise || !props.prompt.trim() || props.prompt.trim().length > 8000} onClick={props.onRevise}>Teacher에 수정 요청</button>
    {props.revising && <button id="stop-teacher" type="button" className="secondary stop-teacher" onClick={props.onStop}>수정 요청 중지</button>}
    <div className="editor">
      <div className="editor-heading"><h3>{props.teacherModel ? '수정 프롬프트 검토' : '프롬프트 직접 수정'}</h3><span className="hint">{props.teacherModel}</span></div>
      <label htmlFor="revised-prompt">현재 편집 프롬프트</label>
      <textarea id="revised-prompt" rows={10} value={props.prompt} maxLength={8000} disabled={props.busy} required
        aria-invalid={noRevision} aria-describedby="revision-note" onPaste={promptPaste.onPaste} onBlur={() => setBlurred('revision')}
        onChange={(event) => { setBlurred(''); props.onPrompt(event.target.value); }} />
      {promptPaste.notice}
      <div className="field-footer"><span id="revision-note" className={noRevision ? 'error-inline' : 'hint'}>{noRevision ? '실행할 프롬프트를 입력해 주세요.' : `${props.prompt.length.toLocaleString()} / 8,000자`}</span><button type="button" disabled={props.busy || !props.prompt.trim()} onClick={props.onRerun}>같은 Student로 재실행</button></div>
    </div>
  </section>;
}
