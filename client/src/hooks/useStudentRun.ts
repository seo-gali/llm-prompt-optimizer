import { useEffect, useRef, useState } from 'react';
import { RequestError, runStudent, type ModelId } from '../api';
import type { StudentRun } from '../components/StudentRunCard';

// 진행 상태는 구독한 실행 카드만 다시 그림
function createRunStore() {
  let run: StudentRun | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => run,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    set(next: StudentRun | null) {
      run = next;
      for (const listener of listeners) listener();
    },
  };
}
export type RunStore = ReturnType<typeof createRunStore>;

export function useStudentRun() {
  const [store] = useState(createRunStore);
  const setRun = store.set;
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  // 사용자 중지는 null 반환, 실패는 예외 전달
  async function start(model: ModelId, prompt: string) {
    const controller = new AbortController();
    request.current = controller;
    const started = Date.now();
    setRun({ model, started, status: 'running', progress: { stage: 'checking' } });
    try {
      const result = await runStudent(model, prompt, controller.signal, progress => {
        setRun({ model, started, status: 'running', progress });
      });
      controller.signal.throwIfAborted();
      setRun({ model, started, ended: Date.now(), status: 'done',
        progress: { stage: 'generating', characters: Array.from(result.output).length } });
      return result;
    } catch (cause) {
      const stopped = controller.signal.aborted;
      const ended = Date.now();
      const last = store.get();
      // 서버가 받지 않은 실행은 진행 카드를 남기지 않음
      const rejected = cause instanceof RequestError && (cause.status === 429 || (cause.status === 0 && last?.progress.stage === 'checking'));
      setRun(!stopped && rejected ? null : last && { ...last, status: stopped ? 'stopped' : 'failed', ended });
      if (!stopped) throw cause;
      return null;
    } finally {
      request.current = null;
    }
  }
  return { store, start, stop: () => request.current?.abort(), reset: () => setRun(null),
    clearFailed: () => { if (store.get()?.status === 'failed') setRun(null); } };
}
