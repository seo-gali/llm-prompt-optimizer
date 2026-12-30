import { useEffect, useState } from 'react';
import type { StudentProgress } from '../../../shared/student-progress';
import Icon from './Icon';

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

export default function StudentRunCard({ run, rerun, onStop }: { run: StudentRun; rerun: boolean; onStop: () => void }) {
  const { model, progress, status } = run;
  const current = positions[progress.stage];
  const labels = ['Ollama 모델 확인', progress.stage === 'registering' ? '최초 해시 등록' : '모델 파일 검증', '첫 응답 대기', '결과 생성'];
  const count = 'characters' in progress ? progress.characters.toLocaleString('ko-KR') + '자' : '';
  const elapsed = <Elapsed started={run.started} ended={run.ended} />;
  if (status === 'done') {
    return <p className="hint run-summary">{rerun && '재실행: '}{count}, {elapsed}</p>;
  }
  const running = status === 'running';
  const metric = 'percent' in progress ? progress.percent + '%' : count;
  return <section className="run-card" data-state={status} aria-label="Student 작업 진행 상황">
    <span className="sr-only" aria-live="polite" aria-atomic="true">{labels[current]} {states[status]}</span>
    <ol className="run-steps">
      {labels.map((label, index) => {
        const active = index === current;
        const state = index < current ? 'past' : active ? 'active' : 'next';
        return <li key={index} className={state} aria-current={active ? 'step' : undefined}>
          <span className="stage-node" aria-hidden="true">{index < current && <Icon name="check" />}</span>
          <span>{label}</span>
          <span className="stage-value" aria-live="off">{active ? (running && metric) || states[status] : index < current ? '완료' : running ? '예정' : '실행 안 함'}</span>
          {active && 'percent' in progress && <progress aria-label={label} value={progress.percent} max={100} />}
        </li>;
      })}
    </ol>
    <div className="run-meta">
      <span>{model}</span>
      {elapsed}
      {running && <button id="stop-student" className="secondary" type="button" onClick={onStop}>실행 중지</button>}
    </div>
  </section>;
}
