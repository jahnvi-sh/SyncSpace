import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The proxy makes frontend and backend one origin, so the login cookie just works.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:5000',
      '/socket.io': { target: 'http://localhost:5000', ws: true },
    },
  },
})
