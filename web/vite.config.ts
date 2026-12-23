import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const staticMode = mode === 'static';

  return {
    plugins: [react()],
    root: 'web',
    publicDir: false,
    base: staticMode ? './' : '/',
    define: {
      'import.meta.env.VITE_APP_MODE': JSON.stringify(
        staticMode ? 'static' : 'server',
      ),
    },
    build: {
      outDir: staticMode ? '../dist-static' : '../public',
      emptyOutDir: true,
    },
    server: {
      port: 5173,
      proxy: {
        '/maps': 'http://localhost:3000',
      },
    },
  };
});
