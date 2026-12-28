import express from 'express';
import type { Express } from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const clientDirectory = fileURLToPath(new URL('../../client/dist/', import.meta.url));

// 빌드 화면, 창 연결 추적, 404를 담당하는 로컬 서버
export function listenLocal(app: Express, port: number) {
  let windows = 0;
  let shutdown: NodeJS.Timeout | undefined;

  if (existsSync(clientDirectory)) app.use(express.static(clientDirectory));
  app.get('/api/window', (req, res) => {
    if (req.method !== 'GET' || req.get('Sec-Fetch-Site') !== 'same-origin' || req.get('Accept') !== 'text/event-stream') {
      res.sendStatus(403);
      return;
    }
    clearTimeout(shutdown);
    windows++;
    res.once('close', () => {
      if (--windows || !server.listening) return;
      shutdown = setTimeout(() => {
        if (windows || !server.listening) return;
        server.close();
        server.closeAllConnections();
      }, 5000).unref();
    });
    res.type('text/event-stream');
    res.write(': connected\n\n');
  });
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: '요청한 API를 찾을 수 없습니다.' } });
  });
  app.use((_req, res) => {
    res.status(404).sendFile('404.html', { root: clientDirectory }, error => {
      if (error && !res.headersSent) res.type('text/plain').send('페이지를 찾을 수 없습니다.');
    });
  });

  const server = app.listen(port, '127.0.0.1');
  server.once('close', () => clearTimeout(shutdown));
  return server;
}
