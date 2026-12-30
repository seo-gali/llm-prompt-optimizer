import type { Ref } from 'react';

export default function ConfirmNewTask({ ref, onConfirm }: { ref: Ref<HTMLDialogElement>; onConfirm: () => void }) {
  return <dialog ref={ref} className="confirm" aria-labelledby="confirm-title" aria-describedby="confirm-note"
    // 대화상자의 포커스 복귀 뒤에 초기화
    onClose={event => { if (event.currentTarget.returnValue === "confirm") onConfirm(); }}>
    <h2 id="confirm-title">새 작업을 시작할까요?</h2>
    <p id="confirm-note">프롬프트, 실행 결과, 임시 저장본이 지워집니다.</p>
    <form method="dialog" className="actions">
      <button className="secondary" autoFocus>취소</button>
      <button className="danger" value="confirm">지우고 새 작업</button>
    </form>
  </dialog>;
}
