import { useEffect, useRef, useState } from 'react';
import { RequestError, revisePrompt, revisionText, type StudentResult } from './api';
import ConfirmNewTask from './components/ConfirmNewTask';
import ExportPanel from './components/ExportPanel';
import PromptPanel from './components/PromptPanel';
import ResultComparison from './components/ResultComparison';
import TeacherRequest from './components/TeacherRequest';
import WorkspaceHeader from './components/WorkspaceHeader';
import { readDraft, useDraft } from './hooks/useDraft';
import { useModels } from './hooks/useModels';
import { useStudentRun } from './hooks/useStudentRun';

const revising = '상위 모델 수정 요청';
const recoveryLabels: Record<string, string> = { 'refresh-models': '모델 선택으로 이동', download: '다운로드로 이동' };

function message(cause: unknown) {
  if (cause instanceof Error && ['TimeoutError', 'AbortError'].includes(cause.name)) return '요청 시간이 초과되었습니다. 연결 상태를 확인해 주세요.';
  return cause instanceof Error ? cause.message : '요청을 처리하지 못했습니다.';
}

export default function App() {
  const [restored] = useState(readDraft);
  const [prompt, setPrompt] = useState(restored ?? '');
  const [current, setCurrent] = useState<StudentResult | null>(null);
  const [previous, setPrevious] = useState<StudentResult | null>(null);
  const [feedback, setFeedback] = useState('');
  const [decision, setDecision] = useState<'pending' | 'improve' | 'satisfied'>('pending');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [recovery, setRecovery] = useState('');
  const [notice, setNotice] = useState(restored ? '작성하던 프롬프트를 복원했습니다.' : '');
  const [focusTarget, focus] = useState('');
  const inFlight = useRef(false);
  const teacherRequest = useRef<AbortController | null>(null);
  const confirmDialog = useRef<HTMLDialogElement>(null);
  const catalog = useModels();
  const student = useStudentRun();
  const draft = useDraft(prompt, restored !== null);
  // 확정 후에는 확정한 결과를 만든 프롬프트를 보여 주고 내보냄
  const shownPrompt = current && decision === 'satisfied' ? current.prompt : prompt;

  useEffect(() => {
    if (!focusTarget || (busy && !focusTarget.startsWith('stop-'))) return;
    const target = document.getElementById(focusTarget);
    target?.focus({ preventScroll: true });
    // 결과는 제목만 걸치지 않게 패널째 노출
    (target?.closest('.results-panel') ?? target)?.scrollIntoView({ block: 'nearest' });
    focus('');
  }, [focusTarget, busy]);

  // 저장하지 않는 결과가 있으면 새로고침과 탭 닫기 전에 확인
  useEffect(() => {
    if (!current) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [current]);

  function showError(text: string, target: string, moveFocus = true) {
    setNotice('');
    setError(text);
    setRecovery(target);
    if (moveFocus) focus('request-error');
  }

  async function refreshModels(manual = false) {
    setError('');
    try {
      const list = await catalog.refresh();
      if (!list || !manual) return;
      const usable = list.some(item => item.available);
      if (!usable) return showError('실행할 수 있는 모델이 없습니다.', 'refresh-models');
      setNotice('모델 목록을 갱신했습니다.');
      focus('student-model');
    } catch (cause) {
      showError(`모델 조회 오류. ${message(cause)}`, 'refresh-models', manual);
    }
  }

  useEffect(() => { void refreshModels(); }, []);

  async function perform(source: string, target: string, action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(source);
    setError('');
    setNotice('');
    try { await action(); } catch (cause) {
      // 앱 서버 끊김과 동시 실행 거절은 Ollama·OpenAI 오류로 표시하지 않음
      const own = cause instanceof RequestError && (cause.status === 0 || cause.status === 429);
      showError(own ? message(cause) : `${source} 오류. ${message(cause)}`, target);
    }
    finally { inFlight.current = false; setBusy(''); }
  }

  function run() {
    const source = prompt.trim();
    const model = current?.model ?? catalog.model;
    if (!source || source.length > 8000) return;
    void perform('하위 모델 실행', 'prompt', async () => {
      focus('stop-student');
      const result = await student.start(model, source);
      if (!result) {
        setNotice('실행을 중지했습니다. 프롬프트와 직전 결과는 그대로 남아 있습니다.');
        focus('prompt');
        return;
      }
      setPrevious(current);
      setCurrent({ ...result, prompt: source });
      setPrompt(source);
      setFeedback('');
      setDecision('pending');
      setNotice('실행이 완료되었습니다. 결과를 확정하거나 프롬프트를 수정해 주세요.');
      focus('results-title');
    });
  }

  function revise() {
    if (!current || !prompt.trim() || current.output.length > 16000) return;
    void perform(revising, 'feedback', async () => {
      const controller = new AbortController();
      teacherRequest.current = controller;
      focus('stop-teacher');
      let result;
      try {
        result = await revisePrompt({ model: current.model, prompt, studentOutput: current.output, feedback }, controller.signal);
      } catch (cause) {
        if (!controller.signal.aborted) throw cause;
        setNotice('수정 요청을 중지했습니다. 이미 전달된 요청은 과금될 수 있습니다.');
        focus('feedback');
        return;
      }
      setPrompt(result.revisedPrompt);
      setNotice(`상위 모델(${result.teacherModel})이 프롬프트를 고쳤습니다. 확인한 뒤 재실행해 주세요.`);
      focus('prompt');
    });
  }

  async function copyRequest() {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(revisionText({ model: current.model, prompt, studentOutput: current.output, feedback }));
      setError('');
      setNotice('요청문을 복사했습니다. ChatGPT에 붙여넣어 주세요.');
    } catch { showError('클립보드 접근이 거부되었습니다. 브라우저에서 클립보드 권한을 허용한 뒤 다시 시도해 주세요.', 'feedback'); }
  }

  function decide(next: 'improve' | 'satisfied') {
    setDecision(next);
    setNotice(next !== 'satisfied' ? '' : prompt.trim() !== current?.prompt
      ? '결과를 확정했습니다. 실행하지 않은 수정 내용은 복사와 TXT에서 제외됩니다.'
      : '결과를 확정했습니다.');
    focus(next === 'satisfied' ? 'copy-prompt' : 'feedback');
  }

  function requestNewTask() {
    if (inFlight.current || catalog.inFlight.current) return;
    const dialog = confirmDialog.current;
    if (!(current || prompt.trim()) || !dialog) return newTask();
    // Escape 취소는 이전 선택값을 남기므로 비움
    dialog.returnValue = '';
    dialog.showModal();
  }

  function newTask() {
    if (inFlight.current || catalog.inFlight.current) return;
    if (draft.enabled) draft.toggle(false);
    student.reset();
    setPrompt(''); setCurrent(null); setPrevious(null);
    setFeedback(''); setDecision('pending');
    setError(''); setNotice('새 작업을 시작했습니다.');
    catalog.selectFirst();
    focus('prompt');
  }

  const step = !current ? 0 : decision === 'pending' ? 1 : decision === 'improve' ? 2 : 3;
  const locked = !!busy;
  const outputTooLong = !!current && current.output.length > 16000;
  // 고친 프롬프트가 있으면 재실행, 없으면 상위 모델 요청이 주요 동작
  const rerunNext = !!current && !!prompt.trim() && prompt.trim() !== current.prompt || catalog.teacherReady && outputTooLong;
  return <div className="app-shell">
    <a className="skip-link" href="#workspace">본문 바로가기</a>
    <WorkspaceHeader disabled={locked || catalog.loading} onNew={requestNewTask} step={step} skippedEdit={!previous} />
    <main id="workspace" tabIndex={-1}>
      <div className="messages">
        <p role="status">{busy === revising ? `${busy} 중…` : notice}</p>
        {error && <div className="error-banner">
          <p id="request-error" tabIndex={-1} role="alert">{error}</p>
          <button className="secondary" onClick={() => { setError(''); focus(recovery); }}>{recoveryLabels[recovery] ?? '입력으로 돌아가기'}</button>
        </div>}
      </div>
      <div className="workspace-grid">
        <PromptPanel mode={!current ? 'new' : decision === 'improve' ? 'edit' : 'locked'} models={catalog.models} model={current?.model ?? catalog.model}
          prompt={shownPrompt} busy={locked} loadingModels={catalog.loading} modelsFailed={catalog.failed} failureShown={catalog.failed && !!error}
          onModel={catalog.setModel} onPrompt={value => { student.clearFailed(); setPrompt(value); }} onRun={run} onRefresh={() => void refreshModels(true)}
          runPrimary={!current || rerunNext}
          request={current && decision === 'improve' && <TeacherRequest feedback={feedback} busy={locked} revising={busy === revising}
            ready={catalog.teacherReady} primary={!rerunNext} outputTooLong={outputTooLong} noPrompt={!prompt.trim()}
            onFeedback={setFeedback} onRevise={revise} onCopy={() => void copyRequest()} onStop={() => teacherRequest.current?.abort()} />}>
          <ExportPanel prompt={shownPrompt} busy={locked} primary={decision === 'satisfied'} saveDraft={draft.enabled} storageError={draft.error}
            onSaveDraft={draft.toggle} onNotice={setNotice} onError={showError} />
        </PromptPanel>
        <ResultComparison previous={previous} current={current} store={student.store} onStop={student.stop}>
          <div className="actions">
            {decision !== 'satisfied' && <button className="secondary" disabled={locked} onClick={() => decide('satisfied')}>결과 확정</button>}
            {decision !== 'improve' && <button className={decision === 'satisfied' ? 'secondary' : undefined} disabled={locked} onClick={() => decide('improve')}>프롬프트 수정</button>}
          </div>
        </ResultComparison>
      </div>
    </main>
    <ConfirmNewTask ref={confirmDialog} onConfirm={newTask} />
    <footer className="page-footer">
      <span>© {new Date().getFullYear()} LLM Prompt Optimizer</span>
      <a href="https://seo-gali.github.io/llm-prompt-optimizer/" target="_blank" rel="noopener noreferrer">사용 안내<span className="sr-only"> (새 탭)</span></a>
    </footer>
  </div>;
}
