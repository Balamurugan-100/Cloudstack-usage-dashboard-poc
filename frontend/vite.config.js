import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: { port: 3000, allowedHosts: ["frontend.tijzfbz6v2um.opentunnel.xyz", "backend.tijzfbz6v2um.opentunnel.xyz"] },
})
