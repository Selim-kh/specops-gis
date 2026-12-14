import { CustomHeightmapTerrainProvider, WebMercatorTilingScheme } from 'cesium';
import { ElevationService, TERRARIUM_MAX_ZOOM } from '../services/elevation.service';

/** Heightmap samples per tile edge (Cesium's usual 65 = 64 cells). */
const SIZE = 65;
const TILE = 256;

/**
 * Cesium terrain from the keyless AWS Terrain Tiles (Terrarium PNGs), the same
 * source the elevation profile and line-of-sight tools use. Tiles use the
 * web-mercator scheme, so Cesium's x/y/level are the PNG's z/x/y directly;
 * levels past the data's maximum are cut out of the deepest tile.
 *
 * Heights are metres above sea level; the ~20–40 m difference to the WGS84
 * ellipsoid is ignored. Sea floor is flattened to sea level so coasts and
 * water show as flat surfaces under the imagery.
 */
export function createTerrariumTerrain(elevation: ElevationService): CustomHeightmapTerrainProvider {
  const flat = new Float32Array(SIZE * SIZE);
  return new CustomHeightmapTerrainProvider({
    width: SIZE,
    height: SIZE,
    tilingScheme: new WebMercatorTilingScheme(),
    callback: async (x: number, y: number, level: number) => {
      const srcZ = Math.min(level, TERRARIUM_MAX_ZOOM);
      const scale = 2 ** (level - srcZ);
      // Cesium caches decoded terrain itself, so don't hold these in the sampler's LRU.
      const tile = await elevation.tile(srcZ, Math.floor(x / scale), Math.floor(y / scale), false);
      if (!tile) return flat;
      const ox = (x % scale) / scale;
      const oy = (y % scale) / scale;
      const out = new Float32Array(SIZE * SIZE);
      for (let j = 0; j < SIZE; j++) {
        const v = (oy + j / (SIZE - 1) / scale) * TILE - 0.5;
        for (let i = 0; i < SIZE; i++) {
          const u = (ox + i / (SIZE - 1) / scale) * TILE - 0.5;
          out[j * SIZE + i] = Math.max(0, bilinear(tile, u, v));
        }
      }
      return out;
    },
  });
}

function bilinear(tile: Float32Array, u: number, v: number): number {
  const cu = Math.max(0, Math.min(TILE - 1, u));
  const cv = Math.max(0, Math.min(TILE - 1, v));
  const x0 = Math.floor(cu);
  const y0 = Math.floor(cv);
  const x1 = Math.min(TILE - 1, x0 + 1);
  const y1 = Math.min(TILE - 1, y0 + 1);
  const tx = cu - x0;
  const ty = cv - y0;
  const a = tile[y0 * TILE + x0] * (1 - tx) + tile[y0 * TILE + x1] * tx;
  const b = tile[y1 * TILE + x0] * (1 - tx) + tile[y1 * TILE + x1] * tx;
  return a * (1 - ty) + b * ty;
}
