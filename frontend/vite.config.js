import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2018',  // Support older Telegram Android WebViews
    cssTarget: 'chrome61',  // Transpile modern CSS (oklch, @layer) for older browsers
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
})
