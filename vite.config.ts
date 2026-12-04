import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages serves the demo under /<repo>/, so the Pages workflow passes
  // that path in BASE_PATH. Local dev and other builds stay at the root.
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
})
