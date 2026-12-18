import { z } from 'zod';
import { ApiError } from '../errors.ts';
import { studentModels, type StudentRequest } from '../schemas/requests.ts';
import { verifyOllamaModel } from '../resource-integrity.ts';

const tagsResponse = z.object({ models: z.array(z.object({ name: z.string(), digest: z.string().optional() })) });
const chatResponse = z.object({
  done: z.literal(true),
  message: z.object({ content: z.string().trim().min(1) }),
});

export type ModelVerifier = (model: string, reportedDigest?: string) => Promise<string>;

export function createOllamaClient(
  baseUrl: string, fetcher: typeof fetch = fetch, timeoutMs = 120_000,
  verifyModel: ModelVerifier = (model, digest) => verifyOllamaModel(model, undefined, undefined, digest),
) {
  async function request(path: string, body?: StudentRequest) {
    try {
      const response = await fetcher(new URL(path, baseUrl), {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify({
          model: body.model, messages: [{ role: 'user', content: body.prompt }], stream: false,
          think: body.model === 'granite4.2:3b' ? false : undefined,
        }) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'error',
      });
      if (!response.ok) {
        if (body && response.status === 404) {
          throw new ApiError(404, 'MODEL_NOT_FOUND', 'Ollama에 선택한 Student 모델이 없습니다.');
        }
        throw new ApiError(502, 'UPSTREAM_ERROR', 'Ollama가 요청을 처리하지 못했습니다.');
      }
      return await response.json();
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)) {
        throw new ApiError(504, 'UPSTREAM_TIMEOUT', 'Ollama Student 호출 시간이 초과되었습니다.');
      }
      if (error instanceof SyntaxError) {
        throw new ApiError(502, 'UPSTREAM_ERROR', 'Ollama 응답 형식이 올바르지 않습니다.');
      }
      throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Ollama에 연결할 수 없습니다. 실행 상태를 확인해 주세요.');
    }
  }

  async function installedModels() {
    const parsed = tagsResponse.safeParse(await request('/api/tags'));
    if (!parsed.success) throw new ApiError(502, 'UPSTREAM_ERROR', 'Ollama 모델 목록이 올바르지 않습니다.');
    return parsed.data.models;
  }

  async function models() {
    const installed = new Set((await installedModels()).map((model) => model.name));
    return studentModels.map((id) => ({ id, available: installed.has(id) }));
  }

  async function run(input: StudentRequest) {
    const installed = (await installedModels()).find((model) => model.name === input.model);
    if (!installed) {
      throw new ApiError(404, 'MODEL_NOT_FOUND', 'Ollama에 선택한 Student 모델이 없습니다.');
    }
    let verifiedHash: string;
    try { verifiedHash = await verifyModel(input.model, installed.digest); }
    catch { throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Student 모델 원본 파일의 해시 검증에 실패했습니다. 서버의 리소스 기록과 모델 저장소를 확인해 주세요.'); }
    if (!verifiedHash || installed.digest !== verifiedHash) {
      throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Ollama API의 Student 모델 해시가 검증한 원본과 다릅니다. 추론 요청을 중단했습니다.');
    }
    const parsed = chatResponse.safeParse(await request('/api/chat', input));
    if (!parsed.success) throw new ApiError(502, 'UPSTREAM_ERROR', 'Ollama Student 응답이 비어 있거나 올바르지 않습니다.');
    return { model: input.model, output: parsed.data.message.content };
  }

  return { models, run };
}
