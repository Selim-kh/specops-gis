/**
 * Runtime configuration loaded from `app-config.json` before the app starts.
 *
 * The real file lives in `public/app-config.json`, which is git-ignored so API
 * keys never land in version control. Copy `public/app-config.example.json`
 * to `public/app-config.json` and fill in your values. When the file is
 * missing, every value falls back to its empty default and the app still runs
 * (CARTO basemaps then load without a key).
 */
export interface RuntimeConfig {
  /** CARTO basemaps API key. Empty string = keyless requests. */
  cartoApiKey: string;
}

const DEFAULTS: RuntimeConfig = {
  cartoApiKey: '',
};

let current: RuntimeConfig = { ...DEFAULTS };

export async function loadRuntimeConfig(): Promise<void> {
  try {
    const res = await fetch('app-config.json', { cache: 'no-store' });
    if (!res.ok) return;
    const data = (await res.json()) as Partial<RuntimeConfig>;
    current = { ...DEFAULTS, ...data };
  } catch {
    // Missing or malformed file: keep the defaults.
    console.warn('[Config] app-config.json not found or invalid; using defaults.');
  }
}

export function runtimeConfig(): RuntimeConfig {
  return current;
}
