import { z } from 'zod';

const environment = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  OLLAMA_BASE_URL: z.url().default('http://127.0.0.1:11434').refine((value) => {
    const url = new URL(value);
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
      && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash;
  }, 'OLLAMA_BASE_URL은 로컬 HTTP 주소여야 합니다.'),
});

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = environment.safeParse(env);
  if (!parsed.success) {
    throw new Error(`서버 설정 오류: ${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}`);
  }
  return {
    port: parsed.data.PORT,
    ollamaBaseUrl: parsed.data.OLLAMA_BASE_URL,
  };
}

export type Config = ReturnType<typeof readConfig>;
