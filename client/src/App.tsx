import { useEffect, useRef, useState } from 'react';
import { getModels, revisePrompt, runStudent, type ModelId, type StudentModel, type StudentResult } from './api';
import StudentForm from './components/StudentForm';
import ResultComparison from './components/ResultComparison';
import type { StudentRun } from './components/StudentRunCard';
import RevisionPanel from './components/RevisionPanel';

export default function App() {
  const [models, setModels] = useState<StudentModel[]>([]);
  const [loadingModels, setLoadingModels] = useState(true);
  const [model, setModel] = useState<ModelId>('');
  const [initialPrompt, setInitialPrompt] = useState('');
  const [currentPrompt, setCurrentPrompt] = useState('');
  const [current, setCurrent] = useState<StudentResult | null>(null);
  const [previous, setPrevious] = useState<StudentResult | null>(null);
  const [feedback, setFeedback] = useState('');
  const [teacherModel, setTeacherModel] = useState<string | null>(null);
  const hasRevision = teacherModel !== null;
  const [decision, setDecision] = useState<'pending' | 'improve' | 'satisfied'>('pending');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const inFlight = useRef(false);
  const studentRequest = useRef<AbortController | null>(null);
  const [studentRun, setStudentRun] = useState<StudentRun | null>(null);
  const modelsInFlight = useRef(false);

  async function refreshModels() {
    if (modelsInFlight.current) return;
    modelsInFlight.current = true;
    setLoadingModels(true);
    setError('');
    try {
      const data = await getModels();
      setModels(data.models);
      if (!current && !data.models.some((item) => item.id === model && item.available)) {
        const first = data.models.find((item) => item.available);
        setModel(first?.id ?? '');
      }
    } catch (cause) {
      setModels([]);
      if (!current) setModel('');
      setError(`Ollama 모델 조회: ${message(cause)}`);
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

  async function perform(source: string, action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(source);
    setError('');
    setNotice('');
    try { await action(); } catch (cause) { setError(`${source}: ${message(cause)}`); }
    finally { inFlight.current = false; setBusy(''); }
  }

  function run(rerun = false) {
    const prompt = (rerun ? currentPrompt : initialPrompt).trim();
    const selected = current?.model ?? model;
    if (!prompt || prompt.length > 8000) return;
    void perform('Ollama Student 실행', async () => {
      const controller = new AbortController();
      studentRequest.current = controller;
      const started = Date.now();
      setStudentRun({ model: selected, started, status: 'running', progress: { stage: 'checking' } });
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
    });
  }

  function revise() {
    if (!current || !feedback.trim() || !currentPrompt.trim() || current.output.length > 16000) return;
    void perform('OpenAI Teacher 수정', async () => {
      const result = await revisePrompt({ model: current.model, prompt: currentPrompt, studentOutput: current.output, feedback });
      setCurrentPrompt(result.revisedPrompt);
      setTeacherModel(result.teacherModel);
      setNotice('수정안이 도착했습니다. 검토·편집한 뒤 같은 Student로 재실행해 주세요.');
    });
  }

  function newTask() {
    if (inFlight.current || modelsInFlight.current) return;
    setStudentRun(null);
    setInitialPrompt(''); setCurrentPrompt(''); setCurrent(null); setPrevious(null);
    setFeedback(''); setTeacherModel(null); setDecision('pending');
    setError(''); setNotice('새 작업을 시작했습니다.');
    setModel(models.find((item) => item.available)?.id ?? '');
  }

  const exportPrompt = current ? currentPrompt : initialPrompt;
  async function copy() {
    try { await navigator.clipboard.writeText(exportPrompt); setNotice('현재 편집 프롬프트를 복사했습니다.'); }
    catch { setError('복사: 클립보드 접근이 거부되었습니다. 프롬프트를 직접 선택해 복사하거나 TXT로 다운로드해 주세요.'); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([exportPrompt], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'llm-prompt.txt'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice('현재 편집 프롬프트를 TXT로 다운로드했습니다.');
  }

  return <div className="app-shell">
    <header className="page-header">
      <div className="brand"><span className="brand-mark" aria-hidden="true">P<span>_</span></span><div><p className="eyebrow">LOCAL WORKSPACE / LLM TOOLS</p><h1>LLM Prompt Optimizer</h1></div></div>
      <button className="secondary" disabled={!!busy || loadingModels} onClick={newTask}>새 작업</button>
    </header>
    <main>
      <div className="intro"><h2>실행하고, 판단하고, 다듬으세요.</h2><p>로컬 Student로 시작하고, 필요할 때 Teacher에 프롬프트 수정을 요청하세요.</p></div>
      <ol className="workflow" aria-label="작업 흐름"><li className={!current ? 'active' : ''}>Student 실행</li><li className={current && decision === 'pending' ? 'active' : ''}>직접 평가</li><li className={decision === 'improve' ? 'active' : ''}>수정 · 재실행</li><li className={decision === 'satisfied' ? 'active' : ''}>결과 확정</li></ol>
      <div className="status-region" aria-live="polite" role="status">{busy ? <span className="loading">{busy} 중…</span> : loadingModels ? 'Ollama 모델 확인 중…' : notice}</div>
      {error && <div className="error-banner" role="alert">{error}</div>}
      <div className="workspace-grid">
        <StudentForm models={models} model={model} prompt={initialPrompt} busy={!!busy} locked={!!current} loadingModels={loadingModels} onModel={setModel} onPrompt={setInitialPrompt} onRun={() => run()} onRefresh={() => void refreshModels()} />
        <ResultComparison previous={previous} current={current} run={studentRun}
          onStop={() => studentRequest.current?.abort()} />
      </div>
      {current && <section className="decision-panel" aria-label="결과 평가">
        <div><h2>{decision === 'satisfied' ? '현재 결과를 확정했습니다.' : '이 결과가 작업 목적에 맞나요?'}</h2><p className="hint">응답의 적합성과 개선 여부는 직접 판단하세요.</p></div>
        <div className="actions"><button className="secondary" disabled={!!busy || decision === 'satisfied'} onClick={() => { setDecision('satisfied'); setNotice('결과를 확정했습니다. 현재 프롬프트를 복사하거나 다운로드할 수 있습니다.'); }}>만족 · 결과 확정</button><button disabled={!!busy || decision === 'improve'} onClick={() => { setDecision('improve'); setNotice('피드백 입력 후 Teacher에 수정을 요청해 주세요.'); }}>개선 요청</button></div>
      </section>}
      {current && decision === 'improve' && <RevisionPanel feedback={feedback} prompt={currentPrompt} teacherModel={teacherModel ?? ''} hasRevision={hasRevision} canRevise={current.output.length <= 16000} busy={!!busy} onFeedback={setFeedback} onPrompt={setCurrentPrompt} onRevise={revise} onRerun={() => run(true)} />}
      <section className="export-panel" aria-label="현재 프롬프트 내보내기"><div><h2>현재 프롬프트 보관</h2><p className="hint">{hasRevision ? '현재 편집 중인 수정 프롬프트를 내보냅니다.' : '화면의 현재 프롬프트를 내보냅니다.'} 새로고침하면 작업 내용이 사라집니다.</p></div><div className="actions"><button className="secondary" disabled={!!busy || !exportPrompt.trim()} onClick={() => void copy()}>프롬프트 복사</button><button className="secondary" disabled={!!busy || !exportPrompt.trim()} onClick={download}>TXT 다운로드</button></div></section>
    </main>
    <footer><span>LLM Prompt Optimizer</span><span>Student first · Teacher on demand · 직접 평가</span></footer>
  </div>;
}
