import OpenAI from 'openai';
import type { Config } from '../config.ts';
import { ApiError } from '../errors.ts';
import type { RevisionRequest } from '../schemas/requests.ts';
import { teacherInstructions } from './prompt-reviser.ts';

export function createPromptReviser(config: Config, fetcher: typeof fetch = fetch, timeoutMs = 60_000) {
  return async (input: RevisionRequest, cancel?: AbortSignal) => {
    cancel?.throwIfAborted();
    const { openaiApiKey: apiKey, openaiModel: model } = config;
    if (!apiKey || !model) {
      throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'OpenAI Teacher 설정이 없습니다. 프로젝트 루트의 .env에 OPENAI_API_KEY와 OPENAI_MODEL을 설정한 뒤 서버를 다시 시작해 주세요.');
    }
    const client = new OpenAI({
      apiKey,
      baseURL: 'https://api.openai.com/v1',
      maxRetries: 0,
      logLevel: 'off',
      timeout: timeoutMs,
      fetch: fetcher,
    });
    try {
      const timeout = AbortSignal.timeout(timeoutMs);
      const signal = cancel ? AbortSignal.any([cancel, timeout]) : timeout;
      const response = await client.responses.create({
        model,
        instructions: teacherInstructions,
        input: [{ role: 'user', content: JSON.stringify(input) }],
        store: false,
      }, { signal });
      const revisedPrompt = response.output_text?.trim();
      if (response.status !== 'completed' || !revisedPrompt || revisedPrompt.length > 8000) {
        throw new ApiError(502, 'UPSTREAM_ERROR', 'OpenAI Teacher 수정안이 비어 있거나, 미완료이거나, 8000자를 초과했습니다.');
      }
      return { revisedPrompt, teacherModel: model };
    } catch (error) {
      cancel?.throwIfAborted();
      if (error instanceof ApiError) throw error;
      const status = error instanceof OpenAI.APIError ? error.status : undefined;
      if (status === 408 || error instanceof OpenAI.APIConnectionTimeoutError || error instanceof OpenAI.APIUserAbortError) {
        throw new ApiError(504, 'UPSTREAM_TIMEOUT', 'OpenAI Teacher 호출 시간이 초과되었습니다.');
      }
      if (status === 429) {
        throw new ApiError(429, 'RATE_LIMITED', 'OpenAI Teacher 사용 한도에 도달했습니다. 한도와 결제 상태를 확인해 주세요.');
      }
      if (error instanceof SyntaxError) {
        throw new ApiError(502, 'UPSTREAM_ERROR', 'OpenAI Teacher 응답 형식이 올바르지 않습니다.');
      }
      throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'OpenAI Teacher를 이용할 수 없습니다. 서버 설정과 연결 상태를 확인해 주세요.');
    }
  };
}
