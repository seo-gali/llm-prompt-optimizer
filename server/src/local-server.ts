import type { Express } from 'express';

export function listenLocal(app: Express, port: number) {
  let windows = 0;
  let shutdown: NodeJS.Timeout | undefined;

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

  const server = app.listen(port, '127.0.0.1');
  server.once('close', () => clearTimeout(shutdown));
  return server;
}
