import { teacherInstructions } from '../../server/src/services/prompt-reviser.ts';
import type { ProgressHandler } from '../../shared/student-progress';

export type ModelId = string;
export type StudentModel = { id: ModelId; available: boolean };
export type StudentResult = { model: ModelId; output: string; prompt: string };
type Revision = { model: ModelId; prompt: string; studentOutput: string; feedback: string };

// status 0 은 앱 서버에 닿지 못한 경우
export class RequestError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
const unreachable = () => new RequestError('앱 서버에 연결할 수 없습니다. 터미널에서 서버를 다시 실행해 주세요.', 0);

function invalidResponse(): never {
  throw new Error('서버 응답 형식이 올바르지 않습니다. 서버 상태를 확인하고 다시 시도해 주세요.');
}

function isProgress(data: unknown): data is Parameters<ProgressHandler>[0] {
  if (!data || typeof data !== 'object' || !('stage' in data)) return false;
  switch (data.stage) {
    case 'checking': case 'waiting': return true;
    case 'registering': case 'verifying':
      return 'percent' in data && typeof data.percent === 'number' && Number.isInteger(data.percent) && data.percent >= 0 && data.percent <= 100;
    case 'generating':
      return 'characters' in data && typeof data.characters === 'number' && Number.isSafeInteger(data.characters) && data.characters >= 0;
    default: return false;
  }
}

async function readProgress(response: Response, report: ProgressHandler) {
  if (!response.body) throw new Error('실행 상태를 읽을 수 없습니다.');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    while (true) {
      // 중지는 그대로 전달, 그 밖의 읽기 실패는 연결 끊김
      const { done, value } = await reader.read().catch(cause => { throw cause.name === 'TypeError' ? unreachable() : cause; });
      if (done) throw new Error('결과가 도착하기 전에 서버 연결이 끊겼습니다.');
      buffer += value;
      let end;
      while ((end = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        if (!line.trim()) continue;
        let event;
        try { event = JSON.parse(line); } catch { invalidResponse(); }
        if (typeof event?.error?.message === 'string') throw new Error(event.error.message);
        if (typeof event?.output === 'string' && typeof event.model === 'string') return event;
        if (!isProgress(event)) invalidResponse();
        report(event);
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

async function request<T>(path: string, body?: unknown, signal?: AbortSignal, report?: ProgressHandler): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json', Accept: report ? 'application/x-ndjson' : 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(250_000)]) : AbortSignal.timeout(250_000),
  }).catch(cause => { throw cause.name === 'TypeError' ? unreachable() : cause; });
  if (report && response.headers.get('Content-Type')?.startsWith('application/x-ndjson')) {
    return readProgress(response, report);
  }
  let data;
  try { data = await response.json(); } catch { throw new Error('서버 응답을 읽을 수 없습니다. API 서버 실행 상태를 확인해 주세요.'); }
  if (!response.ok) {
    const message = data?.error?.message;
    throw new RequestError(typeof message === 'string' ? message : '요청을 처리하지 못했습니다.', response.status);
  }
  return data as T;
}

export async function getModels() {
  const data = await request<{ models: StudentModel[]; teacherReady: boolean }>('/models');
  if (!Array.isArray(data?.models) || typeof data.teacherReady !== 'boolean' || !data.models.every(item =>
    typeof item?.id === 'string' && item.id.length > 0 && item.id.length <= 255 && typeof item.available === 'boolean')) invalidResponse();
  return data;
}
export async function runStudent(model: ModelId, prompt: string, signal: AbortSignal, report: ProgressHandler) {
  const data = await request<Omit<StudentResult, 'prompt'>>('/student/run', { model, prompt }, signal, report);
  if (data?.model !== model || typeof data.output !== 'string' || !data.output.trim()) invalidResponse();
  return data;
}
export async function revisePrompt(input: Revision, signal?: AbortSignal) {
  const data = await request<{ revisedPrompt: string; teacherModel: string }>('/prompts/revise', input, signal);
  if (typeof data?.revisedPrompt !== 'string' || !data.revisedPrompt.trim() || data.revisedPrompt.length > 8000 ||
    typeof data.teacherModel !== 'string' || !data.teacherModel.trim()) invalidResponse();
  return data;
}
// 키가 없을 때 사용자가 쓰는 AI에 직접 붙여넣는 글. API 요청과 같은 지침과 데이터
export function revisionText(input: Revision) {
  // 채팅 화면의 목록을 복사하면 번호가 사라져 코드 블록으로 받음
  return `${teacherInstructions}\n수정된 프롬프트는 복사할 때 번호와 줄바꿈이 빠지지 않도록 코드 블록 하나에 넣어 주세요.\n\n${JSON.stringify(input, null, 2)}`;
}
