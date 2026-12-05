import { resolve } from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/Pakistan-ThermoRail-Engine/',
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        dashboard: resolve(__dirname, 'dashboard.html'),
      },
    },
  },
});
