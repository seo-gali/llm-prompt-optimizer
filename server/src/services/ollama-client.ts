import { z } from 'zod';
import { ApiError } from '../errors.ts';
import type { StudentRequest } from '../schemas/requests.ts';
import { createModelVerifier, isModelId } from '../resource-integrity.ts';
import type { ProgressHandler } from '../../../shared/student-progress.js';

const metadata = z.object({
  capabilities: z.array(z.string()).optional(),
  remote_host: z.string().optional(),
  remote_model: z.string().optional(),
});
const tag = metadata.extend({ name: z.string(), digest: z.string().optional() });
const tagsResponse = z.object({ models: z.array(tag) });
// 끝없는 생성과 개행 없는 스트림의 메모리 상한
const maxOutput = 2 ** 20;
const chatChunk = z.object({
  done: z.boolean(),
  message: z.object({ content: z.string(), thinking: z.string().optional() }),
  error: z.never().optional(),
});

// Ollama NDJSON 수신. 완료된 답변만 앱에 전달.
async function readAnswer(response: Response, refresh: () => void, report?: ProgressHandler) {
  const invalid = () => new ApiError(502, 'UPSTREAM_ERROR', 'Ollama 답변이 비어 있거나 끝까지 도착하지 않았습니다.');
  if (!response.body) throw invalid();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  let output = '';
  let characters = 0;
  let lastUpdate = -Infinity;
  function decode(bytes?: Uint8Array) {
    try { return decoder.decode(bytes, { stream: !!bytes }); }
    catch { throw invalid(); }
  }
  function consume(line: string) {
    if (!line.trim()) return false;
    const part = chatChunk.safeParse(JSON.parse(line));
    if (!part.success) throw invalid();
    const { content, thinking } = part.data.message;
    if (content || thinking) refresh();
    output += content;
    if (output.length > maxOutput) throw new ApiError(502, 'UPSTREAM_ERROR', 'Ollama 답변이 너무 깁니다. 더 짧은 답변을 요청해 주세요.');
    if (report && content) {
      characters += Array.from(content).length;
      const now = performance.now();
      if (now - lastUpdate >= 200) {
        report({ stage: 'generating', characters });
        lastUpdate = now;
      }
    }
    return part.data.done;
  }
  for await (const bytes of response.body) {
    pending += decode(bytes);
    if (pending.length > 2 * maxOutput) throw invalid();
    let end;
    while ((end = pending.indexOf('\n')) !== -1) {
      const done = consume(pending.slice(0, end));
      pending = pending.slice(end + 1);
      if (done) {
        if (!output.trim()) throw invalid();
        return output.trim();
      }
    }
  }
  if (!consume(pending + decode()) || !output.trim()) throw invalid();
  return output.trim();
}

export type ModelVerifier = ReturnType<typeof createModelVerifier>;

export function createOllamaClient(
  baseUrl: string, fetcher: typeof fetch = fetch, timeoutMs?: number,
  verifyModel: ModelVerifier = createModelVerifier(),
) {
  async function request(path: string, body?: Record<string, unknown>, cancel?: AbortSignal, report?: ProgressHandler) {
    cancel?.throwIfAborted();
    const chat = path === '/api/chat';
    const watchdog = new AbortController();
    const wait = timeoutMs ?? (chat ? 240_000 : 15_000);
    const timer = setTimeout(() => watchdog.abort(), wait);
    const signal = cancel ? AbortSignal.any([watchdog.signal, cancel]) : watchdog.signal;
    try {
      const response = await fetcher(new URL(path, baseUrl), {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal,
        redirect: 'error',
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        if (body && response.status === 404) {
          throw new ApiError(404, 'MODEL_NOT_FOUND', 'Ollama에 선택한 Student 모델이 없습니다.');
        }
        throw new ApiError(502, 'UPSTREAM_ERROR', 'Ollama가 요청을 처리하지 못했습니다. Ollama 상태를 확인한 뒤 다시 실행해 주세요.');
      }
      if (chat) return await readAnswer(response, () => timer.refresh(), report);
      return await response.json();
    } catch (error) {
      cancel?.throwIfAborted();
      if (error instanceof ApiError) throw error;
      if (watchdog.signal.aborted || (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name))) {
        const reason = chat ? 'Ollama에서 답변 생성이 진행되지 않았습니다.' : 'Ollama가 모델 조회에 응답하지 않았습니다.';
        throw new ApiError(504, 'UPSTREAM_TIMEOUT', `${Math.ceil(wait / 1000)}초 동안 ${reason} Ollama 상태를 확인한 뒤 다시 실행해 주세요.`);
      }
      if (error instanceof SyntaxError) {
        throw new ApiError(502, 'UPSTREAM_ERROR', 'Ollama 응답 형식이 올바르지 않습니다.');
      }
      throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Ollama에 연결할 수 없습니다. 실행 상태를 확인해 주세요.');
    } finally {
      clearTimeout(timer);
    }
  }

  async function installedModels(cancel?: AbortSignal) {
    const parsed = tagsResponse.safeParse(await request('/api/tags', undefined, cancel));
    if (!parsed.success) throw new ApiError(502, 'UPSTREAM_ERROR', 'Ollama 모델 목록이 올바르지 않습니다.');
    return parsed.data.models.filter(item => isModelId(item.name) && !item.remote_host && !item.remote_model);
  }

  async function capabilities(item: z.infer<typeof tag>, cancel?: AbortSignal) {
    if (item.capabilities?.length) return item.capabilities;
    const info = metadata.safeParse(await request('/api/show', { model: item.name }, cancel));
    if (!info.success || info.data.remote_host || info.data.remote_model) return [];
    return info.data.capabilities ?? [];
  }

  async function models(cancel?: AbortSignal) {
    const installed = await installedModels(cancel);
    const usable = new Array<boolean>(installed.length);
    const queue = installed.entries();
    // 모델 수가 많을 때 기능 조회의 동시 요청 수 제한
    await Promise.all(Array.from({ length: Math.min(installed.length, 8) }, async () => {
      for (const [index, item] of queue) {
        cancel?.throwIfAborted();
        usable[index] = (await capabilities(item, cancel).catch((): string[] => [])).includes('completion');
      }
    }));
    cancel?.throwIfAborted();
    return installed.filter((_, index) => usable[index])
      .map(item => ({ id: item.name, available: /^[a-f0-9]{64}$/.test(item.digest ?? '') }));
  }

  async function run(input: StudentRequest, cancel?: AbortSignal, report?: ProgressHandler) {
    report?.({ stage: 'checking' });
    const installed = (await installedModels(cancel)).find((model) => model.name === input.model);
    if (!installed) {
      throw new ApiError(404, 'MODEL_NOT_FOUND', 'Ollama에 선택한 Student 모델이 없습니다.');
    }
    const features = await capabilities(installed, cancel);
    if (!features.includes('completion')) {
      throw new ApiError(400, 'INVALID_INPUT', '텍스트를 생성할 수 있는 로컬 Ollama 모델을 선택해 주세요.');
    }
    cancel?.throwIfAborted();
    let verifiedHash: string;
    try { verifiedHash = await verifyModel(input.model, installed.digest, cancel, report); }
    catch (error) {
      if (!cancel?.aborted) console.error('모델 해시 검증 실패:', input.model, error instanceof Error ? error.message.split('\n')[0] : error);
      throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Student 모델 원본 파일의 해시 검증에 실패했습니다. 터미널에서 node scripts/pnpm.mjs run resources:diff 를 실행해 차이를 확인해 주세요.');
    }
    cancel?.throwIfAborted();
    const latest = (await installedModels(cancel)).find(item => item.name === input.model);
    if (!verifiedHash || installed.digest !== verifiedHash || latest?.digest !== verifiedHash) {
      throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Ollama API의 Student 모델 해시가 검증한 원본과 다릅니다. 추론 요청을 중단했습니다.');
    }
    report?.({ stage: 'waiting' });
    const output = await request('/api/chat', {
      model: input.model, messages: [{ role: 'user', content: input.prompt }], stream: true,
      think: features.includes('thinking') ? false : undefined,
    }, cancel, report);
    return { model: input.model, output };
  }

  return { models, run };
}
