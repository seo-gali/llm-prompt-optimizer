export const studentModelIds = ['qwen3.5:4b', 'qwen2.5-coder:7b', 'granite4.2:3b'] as const;
export type ModelId = typeof studentModelIds[number];
export type StudentModel = { id: ModelId; available: boolean };
export type StudentResult = { model: ModelId; output: string; prompt: string };

async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(250_000),
  });
  let data;
  try { data = await response.json(); } catch { throw new Error('서버 응답을 읽을 수 없습니다. API 서버 실행 상태를 확인해 주세요.'); }
  if (!response.ok) {
    const message = data?.error?.message;
    throw new Error(typeof message === 'string' ? message : '요청을 처리하지 못했습니다.');
  }
  return data as T;
}

export const getModels = () => request<{ models: StudentModel[] }>('/models');
export const runStudent = (model: ModelId, prompt: string) =>
  request<Omit<StudentResult, 'prompt'>>('/student/run', { model, prompt });
export const revisePrompt = (input: { model: ModelId; prompt: string; studentOutput: string; feedback: string }) =>
  request<{ revisedPrompt: string; teacherModel: string }>('/prompts/revise', input);
