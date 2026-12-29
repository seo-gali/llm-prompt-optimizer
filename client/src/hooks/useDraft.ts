import { useEffect, useState } from 'react';

const draftKey = 'prompt-optimizer.draft';

export function readDraft() {
  try {
    const saved = localStorage.getItem(draftKey);
    if (saved === null) return null;
    // 다른 탭이 덮어써도 새로고침한 탭은 자기 글을 복원
    const own = sessionStorage.getItem(draftKey) ?? saved;
    return own.length <= 8000 ? own : null;
  } catch { return null; }
}

// 프롬프트 한 개의 선택적 임시 저장
export function useDraft(value: string, restored: boolean) {
  const [enabled, setEnabled] = useState(restored);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!enabled) return;
    try {
      localStorage.setItem(draftKey, value);
      sessionStorage.setItem(draftKey, value);
      setError('');
    } catch { setError('임시 저장에 실패했습니다. 프롬프트를 복사하거나 TXT로 저장해 주세요.'); }
  }, [value, enabled]);
  function toggle(next: boolean) {
    setEnabled(next);
    if (next) return;
    try {
      localStorage.removeItem(draftKey);
      sessionStorage.removeItem(draftKey);
      setError('');
    } catch { setError('임시 저장본을 지우지 못했습니다. 브라우저의 사이트 데이터 설정을 확인해 주세요.'); }
  }
  return { enabled, error, toggle };
}
