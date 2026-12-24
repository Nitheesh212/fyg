import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { rawgProxyPlugin } from './server/rawgPlugin'
import { pricesProxyPlugin } from './server/pricesPlugin'

export default defineConfig(({ mode }) => {
  // Server-side only secrets loaded fresh from .env.local / .env / process.env
  const getRawgKey = () => {
    const env = loadEnv(mode, process.cwd(), '')
    return env.RAWG_API_KEY || process.env.RAWG_API_KEY || ''
  }

  const getItadKey = () => {
    const env = loadEnv(mode, process.cwd(), '')
    return env.ITAD_API_KEY || process.env.ITAD_API_KEY || ''
  }

  return {
    plugins: [
      react(),
      tailwindcss(),
      rawgProxyPlugin(getRawgKey),
      pricesProxyPlugin(getItadKey),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router-dom'],
            'vendor-motion': ['framer-motion'],
            'vendor-supabase': ['@supabase/supabase-js'],
            'vendor-icons': ['lucide-react'],
          },
        },
      },
    },
  }
})
