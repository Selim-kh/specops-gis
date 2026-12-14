import { ALL_MODEL_KINDS, buildModelGlb, modelFootprint, modelKindFor } from './procedural-models';

/** Parses a GLB container: header, JSON chunk and BIN chunk. */
function readGlb(buf: ArrayBuffer) {
  const dv = new DataView(buf);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  const length = dv.getUint32(8, true);
  const jsonLength = dv.getUint32(12, true);
  const jsonType = dv.getUint32(16, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLength)));
  const binOffset = 20 + jsonLength;
  const binLength = dv.getUint32(binOffset, true);
  const binType = dv.getUint32(binOffset + 4, true);
  return { magic, version, length, jsonType, json, binLength, binType };
}

describe('procedural 3D models', () => {
  it('has a good number of model kinds', () => {
    expect(ALL_MODEL_KINDS.length).toBeGreaterThanOrEqual(50);
  });

  it.each(ALL_MODEL_KINDS)('builds a valid GLB for %s', (kind) => {
    const buf = buildModelGlb(kind, '#00d4ff');
    const glb = readGlb(buf);
    expect(glb.magic).toBe(0x46546c67); // "glTF"
    expect(glb.version).toBe(2);
    expect(glb.length).toBe(buf.byteLength);
    expect(glb.length % 4).toBe(0);
    expect(glb.jsonType).toBe(0x4e4f534a); // "JSON"
    expect(glb.binType).toBe(0x004e4942); // "BIN\0"

    const { json } = glb;
    expect(json.asset.version).toBe('2.0');
    expect(json.meshes[0].primitives.length).toBeGreaterThan(0);
    // Every accessor must fit inside its buffer view, and the views inside the buffer.
    for (const acc of json.accessors) {
      const view = json.bufferViews[acc.bufferView];
      const size = acc.type === 'VEC3' ? 12 : acc.type === 'SCALAR' ? (acc.componentType === 5125 ? 4 : 2) : 0;
      expect(acc.count * size).toBeLessThanOrEqual(view.byteLength);
      expect(view.byteOffset + view.byteLength).toBeLessThanOrEqual(json.buffers[0].byteLength);
      expect(acc.count).toBeGreaterThan(0);
    }
    expect(json.buffers[0].byteLength).toBeLessThanOrEqual(glb.binLength);
    expect(modelFootprint(kind)).toBeGreaterThan(0);
  });

  it('maps catalog icons to models', () => {
    expect(modelKindFor('apc_tank')).toBe('tank');
    expect(modelKindFor('no_such_icon')).toBeNull();
  });
});
