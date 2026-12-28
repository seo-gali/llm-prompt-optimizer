function holdConnection(signal: AbortSignal) {
  return new Promise<void>(resolve => {
    let stream: EventSource;
    let retry: number | undefined;
    function connect() {
      stream = new EventSource('/api/window');
      stream.onerror = () => {
        stream.close();
        if (!signal.aborted) retry = window.setTimeout(connect, 1000);
      };
    }
    signal.addEventListener('abort', () => {
      window.clearTimeout(retry);
      stream.close();
      resolve();
    }, { once: true });
    connect();
  });
}

export function trackWindow() {
  const controller = new AbortController();
  const { signal } = controller;
  window.addEventListener('pagehide', () => controller.abort(), { once: true });

  // 같은 출처의 탭끼리 연결 하나 공유
  if (navigator.locks) {
    void navigator.locks.request('prompt-optimizer-window', { signal }, () => holdConnection(signal))
      .catch(error => { if (!signal.aborted) throw error; });
  } else {
    void holdConnection(signal);
  }
}
