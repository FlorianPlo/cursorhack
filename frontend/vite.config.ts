import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: '../site/dist',
    emptyOutDir: true,
  },
  server: {
    host: '127.0.0.1',
    port: 4791,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4792,
    strictPort: true,
  },
})
