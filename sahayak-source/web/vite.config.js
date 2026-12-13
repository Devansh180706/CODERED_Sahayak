import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build:preview` makes one self-contained HTML file.
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'preview-file' ? [viteSingleFile()] : [])],
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
}))
