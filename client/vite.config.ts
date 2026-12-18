import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const { PORT = '3001' } = loadEnv(mode, root, 'PORT');
  if (!/^\d+$/.test(PORT) || Number(PORT) < 1 || Number(PORT) > 65535) throw new Error('PORT 설정 오류');
  return {
    cacheDir: '.vite',
    server: {
      host: '127.0.0.1', port: 5173, strictPort: true,
      proxy: { '/api': `http://127.0.0.1:${PORT}` },
    },
  };
});
