import { useState } from 'react';
import { usePasteLimit } from './usePasteLimit';

type Props = {
  feedback: string;
  busy: boolean;
  revising: boolean;
  outputTooLong: boolean;
  noPrompt: boolean;
  onFeedback: (value: string) => void;
  onRevise: () => void;
  onStop: () => void;
};

export default function TeacherRequest(props: Props) {
  const [blurred, setBlurred] = useState(false);
  const paste = usePasteLimit(props.feedback, 4000);
  const empty = !props.feedback.trim();
  const invalid = blurred && empty;
  return <div className="panel-part">
    <div className="field-heading">
      <label htmlFor="feedback">Teacher에 요청할 수정 내용</label>
      <span id="feedback-note" className={invalid ? 'error-inline' : 'hint'}>{invalid ? '수정할 내용을 입력해 주세요.' : `${props.feedback.length.toLocaleString()} / 4,000자`}</span>
    </div>
    <textarea id="feedback" rows={3} maxLength={4000} disabled={props.busy} value={props.feedback} required
      aria-invalid={invalid} aria-describedby="feedback-note cost-note" onPaste={paste.onPaste}
      onBlur={() => setBlurred(true)} onChange={event => { setBlurred(false); props.onFeedback(event.target.value); }} />
    {paste.notice}
    <p id="cost-note" className="cost-note">요청하면 프롬프트, Student 모델명, 직전 결과, 수정 내용이 OpenAI로 전송되며 API 비용이 발생할 수 있습니다.</p>
    {props.outputTooLong && <p className="error-inline">결과가 16,000자를 넘어 Teacher에 요청할 수 없습니다. 프롬프트를 직접 수정해 주세요.</p>}
    {props.revising
      ? <button id="stop-teacher" type="button" className="secondary" onClick={props.onStop}>수정 요청 중지</button>
      : <button type="button" className="secondary" aria-describedby="cost-note" disabled={props.busy || empty || props.outputTooLong || props.noPrompt} onClick={props.onRevise}>Teacher에 수정 요청</button>}
  </div>;
}
