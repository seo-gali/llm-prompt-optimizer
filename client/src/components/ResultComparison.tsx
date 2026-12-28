import { memo, useSyncExternalStore } from 'react';
import type { RunStore } from '../hooks/useStudentRun';
import Icon from './Icon';
import StudentRunCard from './StudentRunCard';
import type { StudentResult as Result } from '../api';

const StudentResult = memo(function StudentResult({ result, title }: { result: Result; title: string }) {
  return <article className="result" aria-label={title}>
    <div className="result-heading"><h3>{title}</h3><span className="mono">{result.model}</span></div>
    <details><summary>이 결과에 사용한 프롬프트</summary><pre>{result.prompt}</pre></details>
    <pre className="output" role="region" aria-label={title + ' 본문'} tabIndex={0}>{result.output}</pre>
  </article>;
});

function RunProgress({ store, onStop }: { store: RunStore; onStop: () => void }) {
  const run = useSyncExternalStore(store.subscribe, store.get);
  return run && <StudentRunCard key={run.started} run={run} onStop={onStop} />;
}

type Props = { previous: Result | null; current: Result | null; store: RunStore; onStop: () => void };

export default function ResultComparison({ previous, current, store, onStop }: Props) {
  // 실행 기록 유무만 구독해 빈 상태 전환
  const started = useSyncExternalStore(store.subscribe, () => store.get() !== null);
  return <section className="panel results-panel" aria-labelledby="results-title">
    <div className="section-heading"><h2 id="results-title" tabIndex={-1}><Icon name="reply" />{previous ? '직전 결과와 비교' : 'Student 실행 결과'}</h2></div>
    <RunProgress store={store} onStop={onStop} />
    {current ? <div className={previous ? 'comparison' : ''}>
      {previous && <StudentResult result={previous} title="직전 결과" />}
      <StudentResult result={current} title={previous ? '재실행 결과' : '현재 결과'} />
    </div> : !started && <div className="empty-result">
      <Icon name="reply" />
      <p>아직 실행 결과가 없습니다.</p>
      <a href="#initial-prompt">프롬프트 작성하기</a></div>}
  </section>;
}
