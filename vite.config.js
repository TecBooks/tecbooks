import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 8322,
    host: true,
    allowedHosts: ['dev.tecbooks.org', 'localhost'],
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'node',
    globals: true,
    // worker/src/game: the game room classes (vitest, for the "@" alias the
    // shared model needs). Other worker tests use node:test (node --test).
    include: ['src/**/*.test.{js,jsx}', 'worker/src/game/**/*.test.js'],
  },
})
