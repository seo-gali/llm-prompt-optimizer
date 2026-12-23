import { useEffect, useRef, useState } from 'react';
import { getModels, revisePrompt, runStudent, type ModelId, type StudentModel, type StudentResult } from './api';
import StudentForm from './components/StudentForm';
import ResultComparison from './components/ResultComparison';
import type { StudentRun } from './components/StudentRunCard';
import RevisionPanel from './components/RevisionPanel';

const draftKey = 'prompt-optimizer.draft';
function readDraft() {
  try {
    const saved = localStorage.getItem(draftKey);
    return saved !== null && saved.length <= 8000 ? saved : null;
  } catch { return null; }
}

export default function App() {
  const [draft] = useState(readDraft);
  const [saveDraft, setSaveDraft] = useState(draft !== null);
  const [storageError, setStorageError] = useState('');
  const [models, setModels] = useState<StudentModel[]>([]);
  const [loadingModels, setLoadingModels] = useState(true);
  const [model, setModel] = useState<ModelId>('');
  const [initialPrompt, setInitialPrompt] = useState(draft ?? '');
  const [currentPrompt, setCurrentPrompt] = useState('');
  const [current, setCurrent] = useState<StudentResult | null>(null);
  const [previous, setPrevious] = useState<StudentResult | null>(null);
  const [feedback, setFeedback] = useState('');
  const [teacherModel, setTeacherModel] = useState<string | null>(null);
  const hasRevision = teacherModel !== null;
  const [decision, setDecision] = useState<'pending' | 'improve' | 'satisfied'>('pending');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(draft ? '이 브라우저에서 작성하던 프롬프트를 복원했습니다.' : '');
  const [focusTarget, focus] = useState('');
  const [recovery, setRecovery] = useState('');
  const exportPrompt = current ? currentPrompt : initialPrompt;
  useEffect(() => {
    if (!saveDraft) return;
    try {
      localStorage.setItem(draftKey, exportPrompt);
      setStorageError('');
    } catch { setStorageError('임시 저장에 실패했습니다. 프롬프트를 복사하거나 TXT로 저장하세요.'); }
  }, [exportPrompt, saveDraft]);
  function toggleDraft(enabled: boolean) {
    setSaveDraft(enabled);
    if (!enabled) {
      try { localStorage.removeItem(draftKey); setStorageError(''); }
      catch { setStorageError('브라우저의 임시 저장본을 지우지 못했습니다. 사이트 데이터 설정을 확인하세요.'); }
    }
  }

  useEffect(() => {
    if (!focusTarget || (busy && focusTarget !== 'stop-student')) return;
    const target = document.getElementById(focusTarget);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
    focus('');
  }, [focusTarget, busy]);

  function showError(text: string, target: string) {
    setError(text);
    setRecovery(target);
    focus('request-error');
  }
  const inFlight = useRef(false);
  const studentRequest = useRef<AbortController | null>(null);
  const [studentRun, setStudentRun] = useState<StudentRun | null>(null);
  const modelsInFlight = useRef(false);

  async function refreshModels(manual = false) {
    if (modelsInFlight.current) return;
    modelsInFlight.current = true;
    setLoadingModels(true);
    setError('');
    try {
      const data = await getModels();
      setModels(data.models);
      if (manual) {
        setNotice(data.models.some(item => item.available) ? '모델 목록을 갱신했습니다.' : '실행 가능한 모델이 없습니다.');
        focus(!current && data.models.some(item => item.available) ? 'student-model' : 'refresh-models');
      }
      if (!current && !data.models.some((item) => item.id === model && item.available)) {
        const first = data.models.find((item) => item.available);
        setModel(first?.id ?? '');
      }
    } catch (cause) {
      setModels([]);
      if (!current) setModel('');
      const text = `Ollama 모델 조회 오류. ${message(cause)}`;
      if (manual) showError(text, 'refresh-models');
      else { setError(text); setRecovery('refresh-models'); }
    } finally {
      modelsInFlight.current = false;
      setLoadingModels(false);
    }
  }

  useEffect(() => { void refreshModels(); }, []);

  function message(cause: unknown) {
    if (cause instanceof Error && ['TimeoutError', 'AbortError'].includes(cause.name)) return '요청 시간이 초과되었습니다. 연결 상태를 확인해 주세요.';
    return cause instanceof Error ? cause.message : '요청을 처리하지 못했습니다.';
  }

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
    const selected = current?.model ?? model;
    if (!prompt || prompt.length > 8000) return;
    const inputId = rerun ? 'revised-prompt' : 'initial-prompt';
    void perform('Ollama Student 실행', inputId, async () => {
      const controller = new AbortController();
      studentRequest.current = controller;
      const started = Date.now();
      setStudentRun({ model: selected, started, status: 'running', progress: { stage: 'checking' } });
      focus('stop-student');
      let result;
      try {
        result = await runStudent(selected, prompt, controller.signal, progress => {
          setStudentRun({ model: selected, started, status: 'running', progress });
        });
        controller.signal.throwIfAborted();
      } catch (cause) {
        const status = controller.signal.aborted ? 'stopped' : 'failed';
        const ended = Date.now();
        setStudentRun(run => run && { ...run, status, ended });
        if (!controller.signal.aborted) throw cause;
        setNotice('Student 실행을 중지했습니다. 입력과 이전 결과는 그대로 남아 있습니다.');
        focus(inputId);
        return;
      } finally {
        studentRequest.current = null;
      }
      setStudentRun({ model: selected, started, ended: Date.now(), status: 'done',
        progress: { stage: 'generating', characters: Array.from(result.output).length } });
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
      setNotice('수정안을 검토하고 편집한 뒤 같은 Student로 재실행해 주세요.');
      focus('revised-prompt');
    });
  }

  function newTask() {
    if (inFlight.current || modelsInFlight.current) return;
    if (saveDraft) toggleDraft(false);
    setStudentRun(null);
    setInitialPrompt(''); setCurrentPrompt(''); setCurrent(null); setPrevious(null);
    setFeedback(''); setTeacherModel(null); setDecision('pending');
    setError(''); setNotice('새 작업을 시작했습니다.');
    setModel(models.find((item) => item.available)?.id ?? '');
    focus('initial-prompt');
  }

  async function copy() {
    try { await navigator.clipboard.writeText(exportPrompt); setNotice('현재 편집 프롬프트를 복사했습니다.'); }
    catch { showError('클립보드 접근이 거부되었습니다. TXT로 다운로드해 주세요.', 'download'); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([exportPrompt], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'llm-prompt.txt'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice('현재 편집 프롬프트를 TXT로 다운로드했습니다.');
  }

  const step = !current ? 0 : decision === 'pending' ? 1 : decision === 'improve' ? 2 : 3;
  return <div className="app-shell">
    <a className="skip-link" href="#workspace">본문 바로가기</a>
    <header className="page-header">
      <div className="brand"><span className="brand-mark" aria-hidden="true">P<span>_</span></span><h1>LLM Prompt Optimizer</h1></div>
      <button className="secondary" disabled={!!busy || loadingModels} onClick={newTask}>새 작업</button>
    </header>
    <main id="workspace" tabIndex={-1}>
      <ol className="workflow" aria-label="작업 흐름">
        {['Student 실행', '직접 평가', '수정과 재실행', '결과 확정'].map((label, i) =>
          <li key={label} aria-current={i === step ? 'step' : undefined}><span aria-hidden="true">{i + 1}</span>{label}</li>)}
      </ol>
      <div className="status-region" aria-live="polite" role="status">{busy ? <span className="loading">{busy} 중…</span> : loadingModels ? 'Ollama 모델 확인 중…' : notice}</div>
      {error && <div className="error-banner">
        <p id="request-error" tabIndex={-1} role="alert">{error}</p>
        <button className="secondary" onClick={() => { setError(''); focus(recovery); }}>
          {recovery === 'refresh-models' ? '모델 설정으로 이동' : recovery === 'download' ? '다운로드로 이동' : '입력으로 돌아가기'}
        </button>
      </div>}
      <div className="workspace-grid">
        <StudentForm models={models} model={model} prompt={initialPrompt} busy={!!busy} locked={!!current} loadingModels={loadingModels} onModel={setModel} onPrompt={setInitialPrompt} onRun={() => run()} onRefresh={() => void refreshModels(true)} />
        <ResultComparison previous={previous} current={current} run={studentRun}
          onStop={() => studentRequest.current?.abort()} />
      </div>
      {current && <section className="decision-panel" aria-label="결과 평가">
        <h2>{decision === 'satisfied' ? '현재 결과를 확정했습니다.' : '이 결과가 작업 목적에 맞나요?'}</h2>
        <div className="actions">
          <button className="secondary" disabled={!!busy || decision === 'satisfied'} onClick={() => { setDecision('satisfied'); setNotice('결과를 확정했습니다.'); focus('copy-prompt'); }}>결과 확정</button>
          <button disabled={!!busy || decision === 'improve'} onClick={() => { setDecision('improve'); setNotice('피드백을 입력해 주세요.'); focus('feedback'); }}>개선 요청</button>
        </div>
      </section>}
      {current && decision === 'improve' && <RevisionPanel feedback={feedback} prompt={currentPrompt} teacherModel={teacherModel ?? ''} hasRevision={hasRevision} canRevise={current.output.length <= 16000} busy={!!busy} onFeedback={setFeedback} onPrompt={setCurrentPrompt} onRevise={revise} onRerun={() => run(true)} />}
      <section className="export-panel" aria-label="현재 프롬프트 내보내기">
        <div>
          <h2>현재 프롬프트 보관</h2>
          <label className="draft-option"><input type="checkbox" checked={saveDraft} onChange={e => toggleDraft(e.target.checked)} aria-describedby="save-note" />이 브라우저에 임시 저장</label>
          <p id="save-note" className="hint">프롬프트 한 개만 저장합니다. 새 작업을 시작하거나 해제하면 지워집니다. 공용 PC에서는 끄세요.</p>
          {storageError && <p role="alert" className="error-inline">{storageError}</p>}
        </div>
        <div className="actions">
          <button id="copy-prompt" className="secondary" disabled={!!busy || !exportPrompt.trim()} onClick={() => void copy()}>프롬프트 복사</button>
          <button id="download" className="secondary" disabled={!!busy || !exportPrompt.trim()} onClick={download}>TXT 다운로드</button>
        </div>
      </section>
    </main>
  </div>;
}
