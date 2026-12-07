/**
 * Entry point of the in-browser server used by the GitHub-only build (VITE_LOCAL_MODE=true).
 * Importing a module registers its routes. Order matters only where two routes could match the same path.
 */
import './core'
import './modules'
export { localFetch } from './http'
export { exportAll, importAll } from './store'
