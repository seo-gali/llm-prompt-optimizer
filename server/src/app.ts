import express from 'express';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Config } from './config.ts';
import { ApiError } from './errors.ts';
import { studentRequest, revisionRequest } from './schemas/requests.ts';
import { createOllamaClient, type ModelVerifier } from './services/ollama-client.ts';
import { createPromptReviser } from './services/openai-client.ts';
import { recordedModels } from './resource-integrity.ts';

export function createApp(config: Config, fetcher: typeof fetch = fetch, verifyModel?: ModelVerifier, ollamaTimeoutMs?: number) {
  const app = express();
  const ollama = createOllamaClient(config.ollamaBaseUrl, fetcher, ollamaTimeoutMs, verifyModel);
  const revise = createPromptReviser(config, fetcher);
  app.disable('x-powered-by');
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    const origin = req.get('origin');
    if (origin) {
      let url: URL;
      try { url = new URL(origin); } catch { return next(new ApiError(400, 'INVALID_INPUT', '허용되지 않은 요청 출처입니다.')); }
      if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
        return next(new ApiError(400, 'INVALID_INPUT', '로컬 화면에서 요청해 주세요.'));
      }
    }
    next();
  });
  app.use(express.json({ limit: '128kb' }));

  const serial = (handler: RequestHandler): RequestHandler => {
    let busy = false;
    return async (req, res, next) => {
      if (busy) return next(new ApiError(400, 'INVALID_INPUT', '이전 요청이 진행 중입니다. 완료 후 다시 시도해 주세요.'));
      busy = true;
      try { await handler(req, res, next); } finally { busy = false; }
    };
  };

  app.get('/api/models', async (_req, res) => {
    res.json({ models: await ollama.models() });
  });
  app.post('/api/student/run', serial(async (req, res) => {
    const input = studentRequest.safeParse(req.body);
    if (!input.success) throw new ApiError(400, 'INVALID_INPUT', 'Student 모델과 프롬프트(1~8000자)를 확인해 주세요.');
    const controller = new AbortController();
    res.once('close', () => {
      if (!res.writableEnded) controller.abort();
    });
    if (req.get('Accept') !== 'application/x-ndjson') {
      res.json(await ollama.run(input.data, controller.signal));
      return;
    }
    res.set('Content-Type', 'application/x-ndjson; charset=utf-8');
    const result = await ollama.run(input.data, controller.signal, progress => {
      if (!res.destroyed) res.write(JSON.stringify(progress) + '\n');
    });
    if (!res.destroyed) res.end(JSON.stringify(result) + '\n');
  }));
  app.post('/api/prompts/revise', serial(async (req, res) => {
    const input = revisionRequest.safeParse(req.body);
    if (!input.success) throw new ApiError(400, 'INVALID_INPUT', '프롬프트(1~8000자), Student 결과(1~16000자), 피드백(1~4000자)을 확인해 주세요.');
    if (!Object.hasOwn(await recordedModels(), input.data.model)) {
      throw new ApiError(400, 'INVALID_INPUT', '먼저 로컬 Student를 실행해 주세요.');
    }
    res.json(await revise(input.data));
  }));

  const clientDirectory = fileURLToPath(new URL('../../client/dist/', import.meta.url));
  if (existsSync(clientDirectory)) app.use(express.static(clientDirectory));

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (res.destroyed) return;
    if (res.headersSent) {
      const detail = error instanceof ApiError
        ? { code: error.code, message: error.message }
        : { code: 'INTERNAL_ERROR', message: '서버 내부 오류가 발생했습니다.' };
      res.end(JSON.stringify({ error: detail }) + '\n');
      return;
    }
    if (error instanceof ApiError) {
      res.status(error.status).json({ error: { code: error.code, message: error.message } });
      return;
    }
    const malformed = error?.type === 'entity.parse.failed' || error?.type === 'entity.too.large';
    res.status(malformed ? 400 : 500).json({ error: {
      code: malformed ? 'INVALID_INPUT' : 'INTERNAL_ERROR',
      message: malformed ? '요청 JSON 형식 또는 본문 크기를 확인해 주세요.' : '서버 내부 오류가 발생했습니다.',
    } });
  };
  app.use(onError);
  return app;
}
