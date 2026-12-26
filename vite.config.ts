import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  build: {
    // WebView2 is evergreen Chromium.
    target: 'chrome115',
    rollupOptions: {
      // The overlay is its own page, so it never loads the settings UI.
      input: { main: resolve('index.html'), overlay: resolve('overlay.html') },
    },
  },
});
