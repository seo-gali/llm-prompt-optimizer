import StudentRunCard, { type StudentRun } from './StudentRunCard';
import type { StudentResult as Result } from '../api';

function StudentResult({ result, title }: { result: Result; title: string }) {
  return <article className="result" aria-label={title}>
    <div className="result-heading"><h3>{title}</h3><span className="mono">{result.model}</span></div>
    <details><summary>이 결과에 사용한 프롬프트</summary><pre>{result.prompt}</pre></details>
    <pre className="output">{result.output}</pre>
  </article>;
}

type Props = { previous: Result | null; current: Result | null; run: StudentRun | null; onStop: () => void };

export default function ResultComparison({ previous, current, run, onStop }: Props) {
  return <section className="panel results-panel" aria-labelledby="results-title">
    <div className="section-heading"><div><p className="eyebrow">OBSERVE & COMPARE</p><h2 id="results-title">{previous ? '직전 결과와 비교' : 'Student 실행 결과'}</h2></div><span className="badge">직접 평가</span></div>
    {run && <StudentRunCard key={run.started} run={run} onStop={onStop} />}
    {current ? <div className={previous ? 'comparison' : ''}>
      {previous && <StudentResult result={previous} title="직전 결과" />}
      <StudentResult result={current} title={previous ? '재실행 결과' : '현재 결과'} />
    </div> : !run && <div className="empty-result"><span className="empty-symbol" aria-hidden="true">[ ]</span><p>첫 응답을 확인해 보세요.</p><span className="hint">프롬프트를 실행하면 여기에 Student 결과가 표시됩니다.</span></div>}
  </section>;
}
