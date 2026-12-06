// GitHub Pages has no server-side rewrites. Serving the app shell as 404.html lets deep links such as
// /<repo>/vocabulary load the SPA, which then routes on the client. (The service worker also handles
// navigation fallback once installed.)
import { copyFileSync, writeFileSync } from 'node:fs'

copyFileSync('dist/index.html', 'dist/404.html')
writeFileSync('dist/.nojekyll', '')
console.log('SPA fallback written: dist/404.html')
