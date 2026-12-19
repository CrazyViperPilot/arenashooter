import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// Dev server uses HTTPS (WebXR on a LAN headset needs a secure context).
// `vite preview` and the smoke test run over plain HTTP.
export default defineConfig(({ command, isPreview }) => {
  const useHttps = process.env.HTTPS !== '0' && command === 'serve' && !isPreview;
  return {
    base: './',
    plugins: useHttps ? [basicSsl()] : [],
    server: {
      port: 5173,
    },
    build: {
      target: 'es2022',
      sourcemap: true,
      chunkSizeWarningLimit: 2000,
    },
    test: {
      environment: 'node',
      include: ['tests/**/*.test.ts'],
    },
  };
});
