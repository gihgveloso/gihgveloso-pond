import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    target: 'es2020',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        path: resolve(__dirname, 'path/index.html'),
        resume: resolve(__dirname, 'resume/index.html'),
        socials: resolve(__dirname, 'socials/index.html'),
        projects: resolve(__dirname, 'projects/index.html'),
      },
    },
  },
});
