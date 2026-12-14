import { runtimeConfig } from '../config/app-config';

/** Appends `?key=` only when a CARTO key is configured. */
function withKey(url: string): string {
  const key = runtimeConfig().cartoApiKey;
  return key ? `${url}?key=${encodeURIComponent(key)}` : url;
}

const CARTO_BASE = 'https://basemaps.cartocdn.com';

/**
 * CARTO basemap URLs. The key comes from `public/app-config.json` at runtime
 * (see core/config/app-config.ts), so these are getters, not constants.
 */
export const CARTO_CONFIG = {
  get apiKey(): string {
    return runtimeConfig().cartoApiKey;
  },
  get rasterDarkUrl(): string {
    return withKey(`${CARTO_BASE}/rastertiles/dark_all/{z}/{x}/{y}{r}.png`);
  },
  get rasterDark3DUrl(): string {
    return withKey(`${CARTO_BASE}/rastertiles/dark_all/{z}/{x}/{y}.png`);
  },
  get rasterVoyagerUrl(): string {
    return withKey(`${CARTO_BASE}/rastertiles/voyager/{z}/{x}/{y}.png`);
  },
  get vectorVoyagerStyleUrl(): string {
    return withKey(`${CARTO_BASE}/gl/voyager-gl-style/style.json`);
  },
};
