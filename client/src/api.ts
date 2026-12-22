import type { ProgressHandler } from '../../shared/student-progress';

export type ModelId = string;
export type StudentModel = { id: ModelId; available: boolean };
export type StudentResult = { model: ModelId; output: string; prompt: string };

async function readProgress(response: Response, report: ProgressHandler) {
  if (!response.body) throw new Error('실행 상태를 읽을 수 없습니다.');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw new Error('최종 답변이 도착하기 전에 서버 연결이 끊겼습니다.');
      buffer += value;
      let end;
      while ((end = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.error) throw new Error(event.error.message);
        if (typeof event.output === 'string' && typeof event.model === 'string') return event;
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
    signal: signal ?? AbortSignal.timeout(250_000),
  });
  if (report && response.headers.get('Content-Type')?.startsWith('application/x-ndjson')) {
    return readProgress(response, report);
  }
  let data;
  try { data = await response.json(); } catch { throw new Error('서버 응답을 읽을 수 없습니다. API 서버 실행 상태를 확인해 주세요.'); }
  if (!response.ok) {
    const message = data?.error?.message;
    throw new Error(typeof message === 'string' ? message : '요청을 처리하지 못했습니다.');
  }
  return data as T;
}

export const getModels = () => request<{ models: StudentModel[] }>('/models');
export const runStudent = (model: ModelId, prompt: string, signal: AbortSignal, report: ProgressHandler) =>
  request<Omit<StudentResult, 'prompt'>>('/student/run', { model, prompt }, signal, report);
export const revisePrompt = (input: { model: ModelId; prompt: string; studentOutput: string; feedback: string }) =>
  request<{ revisedPrompt: string; teacherModel: string }>('/prompts/revise', input);
