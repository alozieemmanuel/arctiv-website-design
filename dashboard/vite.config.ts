import path from 'path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Served at https://arctiv.ca/dashboard/ (built into the website's Cloudflare Pages site)
  base: '/dashboard/',
  plugins: [react()],
  server: { port: 5174 },
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
          ui: ['lucide-react', 'sonner', 'date-fns'],
        },
      },
    },
  },
})
