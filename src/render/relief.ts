import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three';

/**
 * One seamless tile shared by moss, granite, spruce and the gaps in the canopy.
 * R is a broad cloud field, G a carpet of overlapping grains, B the distance to
 * a stone joint and A its cell colour. Mips keep small relief stable on slopes.
 */
let tile: DataTexture | undefined;
export function reliefMap(): DataTexture {
  if (tile) return tile;
  const edge = 256, data = new Uint8Array(edge * edge * 4);
  const byte = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * 255);
  const smooth = (x: number) => x * x * (3 - 2 * x);
  const hash = (x: number, y: number, n: number, seed = 0) => {
    let v = Math.imul(x & (n - 1), 374761393) + Math.imul(y & (n - 1), 668265263) + seed;
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (u: number, v: number, n: number) => {
    const x = Math.floor(u * n), y = Math.floor(v * n);
    const a = smooth(u * n - x), b = smooth(v * n - y);
    return (hash(x, y, n) * (1 - a) + hash(x + 1, y, n) * a) * (1 - b)
      + (hash(x, y + 1, n) * (1 - a) + hash(x + 1, y + 1, n) * a) * b;
  };
  for (let j = 0; j < edge; j++) for (let i = 0; i < edge; i++) {
    const u = i / edge, v = j / edge;
    const fine = noise(u, v, 64), grit = noise(u, v, 128);
    const cloud = .54 * noise(u, v, 4) + .28 * noise(u, v, 8) + .13 * noise(u, v, 16) + .05 * fine;
    const x = u * 16 + .34 * (noise(u, v, 16) - .5) + .15 * (fine - .5);
    const y = v * 16 + .38 * (noise(v, u, 16) - .5) + .18 * (grit - .5);
    let first = 5, second = 5, pigment = 0;
    for (let b = Math.floor(y) - 1; b <= Math.floor(y) + 1; b++) {
      for (let a = Math.floor(x) - 1; a <= Math.floor(x) + 1; a++) {
        const dx = x - a - .1 - .8 * hash(a, b, 16, 97);
        const dy = y - b - .1 - .8 * hash(a, b, 16, 253);
        const d = dx * dx + dy * dy;
        if (d < first) {
          second = first;
          first = d;
          pigment = hash(a, b, 16, 827);
        } else second = Math.min(second, d);
      }
    }
    const p = 4 * (j * edge + i);
    data[p] = byte(cloud);
    data[p + 1] = byte(.31 * (1 - Math.sqrt(first)) + .35 * fine + .34 * grit);
    data[p + 2] = byte((Math.sqrt(second) - Math.sqrt(first)) * 1.9);
    data[p + 3] = byte(pigment);
  }
  tile = new DataTexture(data, edge, edge);
  tile.name = 'forest-relief';
  tile.wrapS = tile.wrapT = RepeatWrapping;
  tile.magFilter = LinearFilter;
  tile.minFilter = LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}

/** Height gradient in the deformed surface's actual tangent plane, including
 * non-uniformly scaled instances. Degenerate triangles keep their old normal. */
export const RELIEF = /* glsl */ `
  uniform sampler2D reliefTile;
  vec3 reliefNormal(vec3 n, vec3 point, float h) {
    vec3 dx = dFdx(point), dy = dFdy(point);
    vec3 r = cross(dy, n), s = cross(n, dx);
    float det = dot(dx, r);
    vec3 slope = (dFdx(h) * r + dFdy(h) * s) * sign(det) / max(abs(det), 1e-8);
    return normalize(n - slope * inversesqrt(1.0 + dot(slope, slope)));
  }
`;
