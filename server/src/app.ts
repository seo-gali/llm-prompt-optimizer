import express from 'express';
import type { ErrorRequestHandler, RequestHandler, Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { Config } from './config.ts';
import { ApiError } from './errors.ts';
import { studentRequest } from './schemas/requests.ts';
import { createOllamaClient, type ModelVerifier } from './services/ollama-client.ts';

const localHosts = ['127.0.0.1', 'localhost', '[::1]'];
const securityHeaders = {
  // 404 화면의 인라인 스타일 허용
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

function connectionSignal(res: Response) {
  const controller = new AbortController();
  if (res.destroyed) controller.abort();
  else res.once('close', () => {
    if (!res.writableEnded) controller.abort();
  });
  return controller.signal;
}

export function createApp(config: Config, fetcher: typeof fetch = fetch, verifyModel?: ModelVerifier, ollamaTimeoutMs?: number) {
  const app = express();
  const ollama = createOllamaClient(config.ollamaBaseUrl, fetcher, ollamaTimeoutMs, verifyModel);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set(securityHeaders);
    next();
  });
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    const requestId = randomUUID();
    res.setHeader('X-Request-Id', requestId);
    res.once('finish', () => {
      console.info(JSON.stringify({ requestId, method: req.method, route: req.route?.path ?? 'unknown',
        status: res.statusCode, error: res.locals.errorCode }));
    });
    const origin = req.get('origin');
    if (origin) {
      let url: URL;
      try { url = new URL(origin); } catch { return next(new ApiError(400, 'INVALID_INPUT', '허용되지 않은 요청 출처입니다.')); }
      if (url.origin !== origin || url.protocol !== 'http:' || !localHosts.includes(url.hostname)
        || ![req.socket.localPort, 5173].includes(Number(url.port || 80))) {
        return next(new ApiError(400, 'INVALID_INPUT', '로컬 화면에서 요청해 주세요.'));
      }
    }
    next();
  });
  // DNS 리바인딩 차단
  app.use((req, _res, next) => {
    next(localHosts.includes(req.hostname) ? undefined : new ApiError(400, 'INVALID_INPUT', '로컬 주소로 접속해 주세요.'));
  });
  app.use(express.json({ limit: '256kb' }));

  const serial = (handler: RequestHandler): RequestHandler => {
    let busy = false;
    return async (req, res, next) => {
      if (busy) return next(new ApiError(429, 'RATE_LIMITED', '이전 요청이 진행 중입니다. 다른 탭의 작업이 끝난 뒤 다시 시도해 주세요.'));
      busy = true;
      try { await handler(req, res, next); } finally { busy = false; }
    };
  };

  app.get('/api/models', async (_req, res) => {
    const models = await ollama.models(connectionSignal(res));
    if (!res.destroyed) res.json({ models });
  });
  app.post('/api/student/run', serial(async (req, res) => {
    const input = studentRequest.safeParse(req.body);
    if (!input.success) throw new ApiError(400, 'INVALID_INPUT', '하위 모델과 프롬프트(1~8000자)를 확인해 주세요.');
    const signal = connectionSignal(res);
    if (req.get('Accept') !== 'application/x-ndjson') {
      const result = await ollama.run(input.data, signal);
      if (!res.destroyed) res.json(result);
      return;
    }
    res.set('Content-Type', 'application/x-ndjson; charset=utf-8');
    const result = await ollama.run(input.data, signal, progress => {
      if (!res.destroyed) res.write(JSON.stringify(progress) + '\n');
    });
    if (!res.destroyed) res.end(JSON.stringify(result) + '\n');
  }));

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (res.destroyed) return;
    const malformed = error?.type === 'entity.parse.failed' || error?.type === 'entity.too.large';
    const failure = error instanceof ApiError ? error : malformed
      ? new ApiError(400, 'INVALID_INPUT', '요청 JSON 형식 또는 본문 크기를 확인해 주세요.')
      : new ApiError(500, 'INTERNAL_ERROR', '서버 내부 오류가 발생했습니다.');
    res.locals.errorCode = failure.code;
    const body = { error: { code: failure.code, message: failure.message } };
    if (res.headersSent) res.end(JSON.stringify(body) + '\n');
    else res.status(failure.status).json(body);
  };
  app.use(onError);
  return app;
}
