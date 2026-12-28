import Icon from './Icon';

type Props = {
  prompt: string;
  busy: boolean;
  saveDraft: boolean;
  storageError: string;
  onSaveDraft: (enabled: boolean) => void;
  onNotice: (message: string) => void;
  onError: (message: string, target: string) => void;
};

export default function ExportPanel(props: Props) {
  const disabled = props.busy || !props.prompt.trim();
  async function copy() {
    try {
      await navigator.clipboard.writeText(props.prompt);
      props.onNotice('프롬프트를 복사했습니다.');
    } catch { props.onError('클립보드 접근이 거부되었습니다. TXT로 다운로드해 주세요.', 'download'); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([props.prompt], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'llm-prompt.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    props.onNotice('프롬프트를 TXT로 다운로드했습니다.');
  }
  return <section className="export-panel" aria-label="현재 프롬프트 내보내기">
    <div>
      <h2 id="storage-title" tabIndex={-1}>프롬프트 보관</h2>
      <label className="draft-option"><input type="checkbox" checked={props.saveDraft} onChange={e => props.onSaveDraft(e.target.checked)} aria-describedby="save-note" />이 브라우저에 임시 저장</label>
      <p id="save-note" className="hint">새 작업을 시작하거나 해제하면 지워집니다. 공용 PC에서는 꺼 주세요.</p>
      {props.storageError && <p role="alert" className="error-inline">{props.storageError}</p>}
    </div>
    <div className="actions">
      <button id="copy-prompt" className="secondary" disabled={disabled} onClick={() => void copy()}><Icon name="copy" />프롬프트 복사</button>
      <button id="download" className="secondary" disabled={disabled} onClick={download}><Icon name="download" />TXT 다운로드</button>
    </div>
  </section>;
}
