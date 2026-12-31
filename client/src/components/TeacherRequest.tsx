import Icon from './Icon';
import { usePasteLimit } from './usePasteLimit';

type Props = {
  feedback: string;
  busy: boolean;
  primary: boolean;
  noPrompt: boolean;
  onFeedback: (value: string) => void;
  onCopy: () => void;
};

export default function TeacherRequest(props: Props) {
  const paste = usePasteLimit(props.feedback, 4000);
  return <div className="teacher-request">
    <div className="field-heading">
      <label htmlFor="feedback">결과에서 아쉬운 점 (선택)</label>
      <span id="feedback-note" className="hint">{props.feedback.length.toLocaleString()} / 4,000자</span>
    </div>
    <textarea id="feedback" rows={3} maxLength={4000} disabled={props.busy} value={props.feedback}
      aria-describedby="feedback-note request-note" onPaste={paste.onPaste}
      onChange={event => props.onFeedback(event.target.value)} />
    {paste.notice}
    <p id="request-note" className="request-note">요청문을 ChatGPT, Gemini, Claude 같은 상위 모델에 붙여넣고, 고쳐 준 프롬프트를 아래 칸에 붙여넣어 주세요.</p>
    <div className="actions">
      <button type="button" className={props.primary ? undefined : 'secondary'} aria-describedby="request-note" disabled={props.busy || props.noPrompt} onClick={props.onCopy}><Icon name="copy" />요청문 복사</button>
    </div>
  </div>;
}
