import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { cspPlugin } from './csp.js'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // The API address the app calls, as src/lib/apiConfig.js reads it
  const env = loadEnv(mode, import.meta.dirname, 'VITE_')
  return {
    plugins: [react(), cspPlugin(env.VITE_API_URL || 'http://localhost:5000')],
  }
})
