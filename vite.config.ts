import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `vite build` → installable offline PWA in dist/
// `vite build --mode artifact` → one self-contained index.html in dist-artifact/ (no service worker)
export default defineConfig(({ mode }) => {
  const artifact = mode === 'artifact'
  return {
    plugins: [
      react(),
      artifact
        ? viteSingleFile()
        : VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png'],
            manifest: {
              name: 'CourtRoom',
              short_name: 'CourtRoom',
              description: 'Live padel scoring, fair sit-outs and an equal bill split for Americano and Mexicano sessions.',
              theme_color: '#0E0F11',
              background_color: '#0E0F11',
              display: 'standalone',
              orientation: 'portrait',
              start_url: '.',
              icons: [
                { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
                { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
                { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
              ],
            },
            workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
          }),
    ],
    build: artifact ? { outDir: 'dist-artifact', emptyOutDir: true } : undefined,
    test: { globals: true, environment: 'node' },
  }
})
