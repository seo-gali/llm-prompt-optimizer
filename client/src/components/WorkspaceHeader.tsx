import Icon from './Icon';

type Props = { disabled: boolean; onNew: () => void; editing: boolean };

export default function WorkspaceHeader({ disabled, onNew, editing }: Props) {
  return <header className="page-header" id="top" tabIndex={-1}>
    <h1>
      <a className="brand" href="#workspace">
        <img src="/favicon.svg" alt="" width="40" height="40" />
        <span>LLM Prompt Optimizer</span>
      </a>
    </h1>
    <button type="button" className="secondary" disabled={disabled} onClick={onNew}>
      <Icon name="add" />새 작업
    </button>
    <button type="button" className="secondary mobile-menu" popoverTarget="quick-nav" aria-label="작업 메뉴">
      <Icon name="menu" />
    </button>
    <nav aria-label="작업 위치" id="quick-nav" popover="auto" onClick={event => {
      if (event.target instanceof HTMLAnchorElement) event.currentTarget.hidePopover();
    }}>
      <a href="#input-title">프롬프트 실행</a>
      <a href="#results-title">실행 결과</a>
      {editing && <a href="#revision-title">프롬프트 수정</a>}
      <a href="#storage-title">프롬프트 보관</a>
    </nav>
  </header>;
}
