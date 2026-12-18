import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const backend = process.env.VITE_BACKEND_URL ?? 'http://127.0.0.1:8080'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 4791,
    strictPort: true,
    proxy: {
      '/api': backend,
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4792,
    strictPort: true,
  },
})
