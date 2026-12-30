import { memo, useSyncExternalStore, type ReactNode } from 'react';
import type { StudentResult as Result } from '../api';
import type { RunStore } from '../hooks/useStudentRun';
import StudentRunCard from './StudentRunCard';

const StudentResult = memo(function StudentResult({ result, title, compared }: { result: Result; title: string; compared: boolean }) {
  return <article className="result" aria-label={title}>
    {compared && <h3>{title}</h3>}
    <details><summary>사용한 프롬프트</summary><pre>{result.prompt}</pre></details>
    <pre className="output" role="region" aria-label={title + ' 본문'} tabIndex={0}>{result.output}</pre>
  </article>;
});

function RunProgress({ store, rerun, onStop }: { store: RunStore; rerun: boolean; onStop: () => void }) {
  const run = useSyncExternalStore(store.subscribe, store.get);
  return run && <StudentRunCard key={run.started} run={run} rerun={rerun} onStop={onStop} />;
}

type Props = { previous: Result | null; current: Result | null; store: RunStore; onStop: () => void; children: ReactNode };

export default function ResultComparison({ previous, current, store, onStop, children }: Props) {
  // 실행 기록 유무만 구독해 빈 상태 전환
  const started = useSyncExternalStore(store.subscribe, () => store.get() !== null);
  const title = previous ? '재실행 결과' : '현재 결과';
  return <section className="panel results-panel" aria-labelledby="results-title">
    <h2 id="results-title" tabIndex={-1}>결과</h2>
    <RunProgress store={store} rerun={!!previous} onStop={onStop} />
    {current ? <>
      <div className={previous ? 'comparison' : undefined}>
        {previous && <StudentResult result={previous} title="직전 결과" compared />}
        <StudentResult result={current} title={title} compared={!!previous} />
      </div>
      {children}
    </> : !started && <p className="empty-result">아직 실행한 결과가 없습니다.</p>}
  </section>;
}
