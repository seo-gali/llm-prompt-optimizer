import { useState, type ClipboardEvent } from 'react';

// 붙여넣기가 글자 수 제한에 걸려 잘렸는지 표시
export function usePasteLimit(value: string, max: number) {
  const [clipped, setClipped] = useState(false);
  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const { selectionStart, selectionEnd } = event.currentTarget;
    const pasted = event.clipboardData.getData('text').replace(/\r\n/g, '\n');
    setClipped(value.length - (selectionEnd - selectionStart) + pasted.length > max);
  }
  const notice = clipped && value.length >= max
    ? <p role="alert" className="error-inline">{max.toLocaleString()}자를 넘는 부분은 잘렸습니다.</p> : null;
  return { onPaste, notice };
}
