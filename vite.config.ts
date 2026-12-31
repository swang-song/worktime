/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages project site is served from /<repo>/, so assets need that base
// at build time. In CI we read the real repo name from GITHUB_REPOSITORY, so
// renaming the repo just works; local builds fall back to 'worktime'.
// Dev/preview always serve from root for simplicity.
const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'worktime'

export default defineConfig(({ command }) => ({
  base: command === 'build' ? `/${repoName}/` : '/',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Work Time',
        short_name: 'Work Time',
        description: 'Offline work-time & pay tracker',
        theme_color: '#1B5E20',
        background_color: '#1B5E20',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
      },
    }),
  ],
  test: {
    environment: 'node',
  },
}))
