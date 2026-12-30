import Icon from './Icon';
import { usePasteLimit } from './usePasteLimit';

type Props = {
  feedback: string;
  busy: boolean;
  revising: boolean;
  ready: boolean;
  primary: boolean;
  outputTooLong: boolean;
  noPrompt: boolean;
  onFeedback: (value: string) => void;
  onRevise: () => void;
  onCopy: () => void;
  onStop: () => void;
};

export default function TeacherRequest(props: Props) {
  const paste = usePasteLimit(props.feedback, 4000);
  const blocked = props.busy || props.noPrompt;
  const look = props.primary ? undefined : 'secondary';
  return <div className="teacher-request">
    <div className="field-heading">
      <label htmlFor="feedback">결과에서 아쉬운 점 (선택)</label>
      <span id="feedback-note" className="hint">{props.feedback.length.toLocaleString()} / 4,000자</span>
    </div>
    <textarea id="feedback" rows={3} maxLength={4000} disabled={props.busy} value={props.feedback}
      aria-describedby="feedback-note request-note" onPaste={paste.onPaste}
      onChange={event => props.onFeedback(event.target.value)} />
    {paste.notice}
    <p id="request-note" className="request-note">{props.ready
      ? '요청하면 프롬프트, 하위 모델 이름, 직전 결과, 아쉬운 점이 OpenAI로 전송되며 API 비용이 발생할 수 있습니다.'
      : 'OpenAI 키가 설정되지 않았습니다. 요청문을 ChatGPT에 붙여넣고, 고쳐 준 프롬프트를 아래 칸에 붙여넣어 주세요.'}</p>
    {props.ready && props.outputTooLong && <p className="error-inline">결과가 16,000자를 넘어 상위 모델에 요청할 수 없습니다. 프롬프트를 직접 수정해 주세요.</p>}
    <div className="actions">
      {props.revising
        ? <button id="stop-teacher" type="button" className="secondary" onClick={props.onStop}>수정 요청 중지</button>
        : props.ready
          ? <button type="button" className={look} aria-describedby="request-note" disabled={blocked || props.outputTooLong} onClick={props.onRevise}>상위 모델에 수정 요청</button>
          : <button type="button" className={look} aria-describedby="request-note" disabled={blocked} onClick={props.onCopy}><Icon name="copy" />ChatGPT용 요청문 복사</button>}
    </div>
  </div>;
}
