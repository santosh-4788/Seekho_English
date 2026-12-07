import { defineConfig, loadEnv, type Plugin } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages serves a project site from /<repository-name>/. CI sets VITE_BASE_PATH accordingly;
// locally the app runs from "/".
const base = process.env.VITE_BASE_PATH ?? '/'

/**
 * Content-Security-Policy for the built site. GitHub Pages cannot send response headers, so the policy goes in a
 * <meta> tag (frame-ancestors is not available that way; the API itself sends frame-ancestors 'none').
 * Only build output gets it: the dev server needs inline scripts and a websocket for hot reload.
 */
function contentSecurityPolicy(): Plugin {
  let api = 'http://localhost:5080'
  return {
    name: 'seekho-csp',
    apply: 'build',
    configResolved(c) { api = (loadEnv(c.mode, process.cwd(), 'VITE_').VITE_API_BASE_URL || api).replace(/\/$/, '') },
    transformIndexHtml() {
      const origin = new URL(api).origin
      const policy = [
        "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
        `img-src 'self' data: blob: ${origin} https://*.trycloudflare.com`, `media-src 'self' blob: ${origin} https://*.trycloudflare.com`,
        `connect-src 'self' ${origin} https://*.trycloudflare.com`,
        "font-src 'self'", "worker-src 'self'", "manifest-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
      ].join('; ')
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }]
    },
  }
}

export default defineConfig({
  base,
  oxc: { jsx: { runtime: 'automatic' } },
  // Practice content lives in ../learning-content (shared with the backend); allow the dev server to read it.
  server: { fs: { allow: ['..'] } },
  plugins: [
    contentSecurityPolicy(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/*.png'],
      manifest: {
        name: 'Seekho English — Learning Portal',
        short_name: 'Seekho English',
        description: 'Learn English from beginner to professional, with Hindi explanations.',
        theme_color: '#0a8074',
        background_color: '#f8fafc',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell is precached so the portal opens offline; API calls are never cached by the service worker
        // (offline data lives in IndexedDB and is synchronised explicitly).
        navigateFallback: `${base}index.html`,
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
  build: {
    // Older phones still in family use: iPhones on iOS 14+ and Android Chrome 87+. Newer syntax is rewritten for them.
    target: ['es2020', 'safari14', 'chrome87', 'edge88', 'firefox78'],
  },
  test: {
    environment: 'node',
    // Several tests build the whole question bank / content in memory; allow time on busy machines and CI runners.
    testTimeout: 30000,
    include: ['src/**/*.test.ts'],
  },
} as any)
