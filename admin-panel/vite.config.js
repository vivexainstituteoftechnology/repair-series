import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiProxyTarget = (
    env.VITE_WEBSITE_API_URL ||
    process.env.VITE_WEBSITE_API_URL ||
    (mode === 'development' ? 'http://localhost:3000' : 'https://www.repairseries.in')
  ).replace(/\/$/, '')

  return {
    base: env.VITE_BASE_PATH || process.env.VITE_BASE_PATH || '/admin/',
    plugins: [react()],
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: false,
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
          secure: true,
        },
      },
    },
    preview: {
      host: '127.0.0.1',
      port: 4173,
      strictPort: false,
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
          secure: true,
        },
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('firebase')) return 'firebase-vendor'
              if (id.includes('recharts')) return 'charts-vendor'
              if (id.includes('react-router') || id.includes('react-dom') || id.includes('/react/')) return 'react-vendor'
              if (id.includes('lucide-react')) return 'icons-vendor'
              return 'vendor'
            }
          },
        },
      },
      chunkSizeWarningLimit: 1000,
    },
  }
})
