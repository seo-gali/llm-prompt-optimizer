import Icon from './Icon';

const steps = ['Student 실행', '결과 평가', '프롬프트 수정', '결과 확정'];

type Props = { disabled: boolean; onNew: () => void; step: number; skippedEdit: boolean };

export default function WorkspaceHeader({ disabled, onNew, step, skippedEdit }: Props) {
  // 재실행 없이 확정하면 수정 단계는 완료 표시하지 않음
  const done = (i: number) => i < step && !(i === 2 && skippedEdit);
  return <header className="page-header">
    <h1>
      <a className="brand" href="#workspace">
        <img src="/favicon.svg" alt="" width="32" height="32" />
        <span>LLM Prompt Optimizer</span>
      </a>
    </h1>
    <ol className="workflow" aria-label="작업 흐름">
      {steps.map((label, i) =>
        <li key={label} aria-current={i === step ? 'step' : undefined} className={done(i) ? 'complete' : undefined}>
          <span aria-hidden="true">{done(i) ? <Icon name="check" /> : i + 1}</span>{label}
        </li>)}
    </ol>
    <button type="button" className="secondary" disabled={disabled} onClick={onNew}>
      <Icon name="add" />새 작업
    </button>
  </header>;
}
