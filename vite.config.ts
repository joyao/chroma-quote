import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { localChromaApiPlugin } from './server/localApiPlugin.ts';

export default defineConfig({
  base: './',
  plugins: [react(), localChromaApiPlugin()],
  build: {
    sourcemap: false,
  },
});
