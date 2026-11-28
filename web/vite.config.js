import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  server: { proxy: { '/api': 'http://localhost:4530' } },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        board: resolve(import.meta.dirname, 'board/index.html'),
        vault: resolve(import.meta.dirname, 'vault/index.html'),
        launch: resolve(import.meta.dirname, 'launch/index.html'),
      },
    },
  },
});
