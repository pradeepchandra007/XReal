/**
 * Map tile source.
 *
 * `tile.openstreetmap.org` is donation-funded community infrastructure — its
 * usage policy warns commercial services that access can be withdrawn without
 * notice. Stadia Maps serves the same OSM data under a paid plan with an SLA,
 * so it's used whenever a key is configured, with OSM as a development
 * fallback.
 *
 * Set VITE_STADIA_API_KEY in admin/.env.local (and in the build environment on
 * the server — Vite inlines it at build time, so a running process won't pick
 * up a change without a rebuild).
 */

const STADIA_KEY = (import.meta.env.VITE_STADIA_API_KEY as string | undefined) ?? ''

/**
 * Stadia style slug. `osm_bright` is the full-colour OSM render — green parks,
 * blue water, coloured roads — which reads better for property browsing than a
 * muted base. Alternatives: `alidade_smooth` (low contrast), `outdoors`
 * (terrain/trails), `alidade_smooth_dark`, `alidade_satellite` (costs 4
 * credits/tile rather than 1).
 */
const STADIA_STYLE = 'osm_bright'

export const USING_STADIA = !!STADIA_KEY

/**
 * `{r}` expands to "@2x" on retina screens — Leaflet fills it in and Stadia
 * serves the high-DPI tile, which matters on phones.
 */
export const TILE_URL = STADIA_KEY
  ? `https://tiles.stadiamaps.com/tiles/${STADIA_STYLE}/{z}/{x}/{y}{r}.png?api_key=${STADIA_KEY}`
  : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'

/** Attribution is a licence condition for both providers — always render it. */
export const TILE_ATTRIBUTION = STADIA_KEY
  ? '&copy; <a href="https://stadiamaps.com/" target="_blank" rel="noopener">Stadia Maps</a> &copy; <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
  : '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'

export const TILE_OPTIONS = { attribution: TILE_ATTRIBUTION, maxZoom: 19 }
