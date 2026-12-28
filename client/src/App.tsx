import { useEffect, useRef, useState } from 'react';
import { revisePrompt, type StudentResult } from './api';
import ExportPanel from './components/ExportPanel';
import Icon from './components/Icon';
import ResultComparison from './components/ResultComparison';
import RevisionPanel from './components/RevisionPanel';
import StudentForm from './components/StudentForm';
import WorkspaceHeader from './components/WorkspaceHeader';
import { readDraft, useDraft } from './hooks/useDraft';
import { useModels } from './hooks/useModels';
import { useStudentRun } from './hooks/useStudentRun';

const steps = ['Student 실행', '직접 평가', '수정과 재실행', '결과 확정'];
const recoveryLabels: Record<string, string> = { 'refresh-models': '모델 설정으로 이동', download: '다운로드로 이동' };

function message(cause: unknown) {
  if (cause instanceof Error && ['TimeoutError', 'AbortError'].includes(cause.name)) return '요청 시간이 초과되었습니다. 연결 상태를 확인해 주세요.';
  return cause instanceof Error ? cause.message : '요청을 처리하지 못했습니다.';
}

export default function App() {
  const [restored] = useState(readDraft);
  const [initialPrompt, setInitialPrompt] = useState(restored ?? '');
  const [currentPrompt, setCurrentPrompt] = useState('');
  const [current, setCurrent] = useState<StudentResult | null>(null);
  const [previous, setPrevious] = useState<StudentResult | null>(null);
  const [feedback, setFeedback] = useState('');
  const [teacherModel, setTeacherModel] = useState<string | null>(null);
  const [decision, setDecision] = useState<'pending' | 'improve' | 'satisfied'>('pending');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [recovery, setRecovery] = useState('');
  const [notice, setNotice] = useState(restored ? '작성하던 프롬프트를 복원했습니다.' : '');
  const [focusTarget, focus] = useState('');
  const inFlight = useRef(false);
  const catalog = useModels();
  const student = useStudentRun();
  const editing = current ? currentPrompt : initialPrompt;
  const draft = useDraft(editing, restored !== null);
  // 확정 후에는 확정한 결과를 만든 프롬프트를 내보냄
  const exportPrompt = current && decision === 'satisfied' ? current.prompt : editing;

  useEffect(() => {
    if (!focusTarget || (busy && focusTarget !== 'stop-student')) return;
    const target = document.getElementById(focusTarget);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
    focus('');
  }, [focusTarget, busy]);

  function showError(text: string, target: string, moveFocus = true) {
    setError(text);
    setRecovery(target);
    if (moveFocus) focus('request-error');
  }

  async function refreshModels(manual = false) {
    setError('');
    try {
      const list = await catalog.refresh(!!current);
      if (!list || !manual) return;
      const usable = list.some(item => item.available);
      setNotice(usable ? '모델 목록을 갱신했습니다.' : '실행할 수 있는 모델이 없습니다.');
      focus(!current && usable ? 'student-model' : 'refresh-models');
    } catch (cause) {
      showError(`Ollama 모델 조회 오류. ${message(cause)}`, 'refresh-models', manual);
    }
  }

  useEffect(() => { void refreshModels(); }, []);

  async function perform(source: string, target: string, action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(source);
    setError('');
    setNotice('');
    try { await action(); } catch (cause) { showError(`${source} 오류. ${message(cause)}`, target); }
    finally { inFlight.current = false; setBusy(''); }
  }

  function run(rerun = false) {
    const prompt = (rerun ? currentPrompt : initialPrompt).trim();
    const model = current?.model ?? catalog.model;
    if (!prompt || prompt.length > 8000) return;
    const inputId = rerun ? 'revised-prompt' : 'initial-prompt';
    void perform('Ollama Student 실행', inputId, async () => {
      focus('stop-student');
      const result = await student.start(model, prompt);
      if (!result) {
        setNotice('실행을 중지했습니다. 입력과 이전 결과는 그대로 남아 있습니다.');
        focus(inputId);
        return;
      }
      setPrevious(current);
      setCurrent({ ...result, prompt });
      setCurrentPrompt(prompt);
      setFeedback('');
      setDecision('pending');
      setNotice('Student 실행이 완료되었습니다. 결과를 직접 평가해 주세요.');
      focus('results-title');
    });
  }

  function revise() {
    if (!current || !feedback.trim() || !currentPrompt.trim() || current.output.length > 16000) return;
    void perform('OpenAI Teacher 수정', 'feedback', async () => {
      const result = await revisePrompt({ model: current.model, prompt: currentPrompt, studentOutput: current.output, feedback });
      setCurrentPrompt(result.revisedPrompt);
      setTeacherModel(result.teacherModel);
      setNotice('수정안을 검토한 뒤 같은 Student로 재실행해 주세요.');
      focus('revised-prompt');
    });
  }

  function decide(next: 'improve' | 'satisfied') {
    setDecision(next);
    setNotice(next === 'satisfied' ? '결과를 확정했습니다.' : '');
    focus(next === 'satisfied' ? 'copy-prompt' : 'feedback');
  }

  function newTask() {
    if (inFlight.current || catalog.inFlight.current) return;
    if (draft.enabled) draft.toggle(false);
    student.reset();
    setInitialPrompt(''); setCurrentPrompt(''); setCurrent(null); setPrevious(null);
    setFeedback(''); setTeacherModel(null); setDecision('pending');
    setError(''); setNotice('새 작업을 시작했습니다.');
    catalog.selectFirst();
    focus('initial-prompt');
  }

  const step = !current ? 0 : decision === 'pending' ? 1 : decision === 'improve' ? 2 : 3;
  return <div className="app-shell">
    <a className="skip-link" href="#workspace">본문 바로가기</a>
    <WorkspaceHeader disabled={!!busy || catalog.loading} onNew={newTask} editing={!!current && decision === 'improve'} />
    <main id="workspace" tabIndex={-1}>
      <ol className="workflow" aria-label="작업 흐름">
        {steps.map((label, i) =>
          <li key={label} aria-current={i === step ? 'step' : undefined} className={i < step ? 'complete' : undefined}>
            <span aria-hidden="true">{i < step ? <Icon name="check" /> : i + 1}</span>{label}
          </li>)}
      </ol>
      <div className="status-region" aria-live="polite" role="status">{busy ? <span className="loading">{busy} 중…</span> : catalog.loading ? 'Ollama 모델 확인 중…' : notice}</div>
      {error && <div className="error-banner">
        <p id="request-error" tabIndex={-1} role="alert">{error}</p>
        <button className="secondary" onClick={() => { setError(''); focus(recovery); }}>{recoveryLabels[recovery] ?? '입력으로 돌아가기'}</button>
      </div>}
      <div className="workspace-grid">
        <StudentForm models={catalog.models} model={current?.model ?? catalog.model} prompt={initialPrompt} busy={!!busy} locked={!!current} loadingModels={catalog.loading} onModel={catalog.setModel} onPrompt={setInitialPrompt} onRun={() => run()} onRefresh={() => void refreshModels(true)} />
        <ResultComparison previous={previous} current={current} store={student.store} onStop={student.stop} />
      </div>
      {current && <section className="decision-panel" aria-label="결과 평가">
        <h2>{decision === 'satisfied' ? '현재 결과를 확정했습니다.' : '이 결과가 작업 목적에 맞나요?'}</h2>
        <div className="actions">
          <button className="secondary" disabled={!!busy || decision === 'satisfied'} onClick={() => decide('satisfied')}>결과 확정</button>
          <button disabled={!!busy || decision === 'improve'} onClick={() => decide('improve')}>개선 요청</button>
        </div>
      </section>}
      {current && decision === 'improve' && <RevisionPanel feedback={feedback} prompt={currentPrompt} teacherModel={teacherModel ?? ''} hasRevision={teacherModel !== null} canRevise={current.output.length <= 16000} busy={!!busy} onFeedback={setFeedback} onPrompt={setCurrentPrompt} onRevise={revise} onRerun={() => run(true)} />}
      <ExportPanel prompt={exportPrompt} busy={!!busy} saveDraft={draft.enabled} storageError={draft.error}
        onSaveDraft={draft.toggle} onNotice={setNotice} onError={showError} />
    </main>
    <footer className="page-footer">
      <span>© {new Date().getFullYear()} LLM Prompt Optimizer</span>
      <a href="https://seo-gali.github.io/llm-prompt-optimizer/" target="_blank" rel="noopener noreferrer">사용 안내<span className="sr-only"> (새 탭)</span></a>
      <a href="#top">맨 위로 <Icon name="up" /></a>
    </footer>
  </div>;
}
