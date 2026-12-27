import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import sharePages from './build/sharePages.js'

// GitHub Pages serves the site at https://<user>.github.io/<repo>/, so the build needs "/<repo>/" as its base.
// In GitHub Actions the repo name comes from GITHUB_REPOSITORY; VITE_BASE overrides it; otherwise "/".
function basePath() {
  if (process.env.VITE_BASE) return process.env.VITE_BASE;
  const repo = (process.env.GITHUB_REPOSITORY || '').split('/')[1];
  if (!repo || repo.endsWith('.github.io')) return '/';
  return `/${repo}/`;
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  base: command === 'serve' ? '/' : basePath(),
  plugins: [react(), sharePages()],
}))
