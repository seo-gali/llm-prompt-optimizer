import { useEffect, useState } from 'react';
import type { StudentProgress } from '../../../shared/student-progress';
import './StudentRunCard.css';

export type StudentRun = {
  model: string;
  started: number;
  ended?: number;
  status: 'running' | 'done' | 'stopped' | 'failed';
  progress: StudentProgress;
};

const states = { running: '진행 중', done: '완료', stopped: '중지', failed: '실패' };
const positions = { checking: 0, registering: 1, verifying: 1, waiting: 2, generating: 3 };

function Elapsed({ started, ended }: Pick<StudentRun, 'started' | 'ended'>) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (ended !== undefined) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ended]);
  const seconds = Math.max(0, Math.floor(((ended ?? now) - started) / 1000));
  return <span role="timer">{Math.floor(seconds / 60)}분 {seconds % 60}초 경과</span>;
}

export default function StudentRunCard({ run, onStop }: { run: StudentRun; onStop: () => void }) {
  const { model, progress, status } = run;
  const current = positions[progress.stage];
  const labels = ['Ollama 모델 확인', progress.stage === 'registering' ? '최초 해시 등록' : '모델 파일 검증', '첫 응답 대기', '답변 생성'];
  const count = 'characters' in progress ? progress.characters.toLocaleString('ko-KR') + '자' : '';
  const elapsed = <Elapsed started={run.started} ended={run.ended} />;
  if (status === 'done') {
    return <div className="run-summary">실행 완료, {count}, {elapsed}</div>;
  }
  const running = status === 'running';
  const metric = 'percent' in progress ? progress.percent + '%' : count;
  return <section className="run-card" data-state={status} aria-label="Student 작업 진행 상황">
    <div className="run-heading">
      <span className="run-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
          <path fillRule="evenodd" d="M12 1 22 6.5v11L12 23 2 17.5v-11ZM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8"/>
        </svg>
      </span>
      <h3>로컬 모델 실행</h3>
      <span className="stage-meter" aria-hidden="true">
        {labels.map((_, index) => <i key={index} className={index < current ? 'past' : index === current ? 'active' : ''} />)}
      </span>
      <span className="stage-label">{running ? `${current + 1} / 4단계` : states[status]}</span>
    </div>
    <span className="sr-only" aria-live="polite" aria-atomic="true">{labels[current]} {states[status]}</span>
    <ol className="run-steps">
      {labels.map((label, index) => {
        const active = index === current;
        const state = index < current ? 'past' : active ? 'active' : 'next';
        return <li key={index} className={state} aria-current={active ? 'step' : undefined}>
          <span className="stage-node" aria-hidden="true">{index < current ? '✓' : ''}</span>
          <span>{label}</span>
          <span className="stage-value" aria-live="off">{active ? (running && metric) || states[status] : index < current ? '완료' : '예정'}</span>
          {active && 'percent' in progress && <progress aria-label={label} value={progress.percent} max={100} />}
        </li>;
      })}
    </ol>
    <div className="run-meta">
      <span className="model-chip">{model}</span>
      <span className="run-time">
        <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <circle cx="10" cy="10" r="8"/><path d="M10 5v5l3 2"/>
        </svg>
        {elapsed}
      </span>
      {running && <button id="stop-student" className="secondary" type="button" onClick={onStop}>실행 중지</button>}
    </div>
  </section>;
}
