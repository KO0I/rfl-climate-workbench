/** @file Keep cloud density sampling consistent across CPU and GPU paths. */

// Same deterministic 32^3 noise bytes and wrapping/trilinear sampling as
// RFL JS dist/cloud-noise.js. No runtime texture generation loops beyond 32^3.
/** Generate the reproducible 32 by 32 by 32 noise volume. */
export function makeCloudNoise() {
  const data = new Uint8Array(32 * 32 * 32); // One unsigned byte per voxel, X varying fastest.
  let state = 0x9e3779b9; // Fixed xorshift sequence shared by all cloud volumes.
  for (let i = 0; /* Index into `data` during this pass. */ i < data.length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    data[i] = state >>> 24;
  }
  return data;
}
let bytes; // Reuse the volume across exposure samples.
/** Trilinearly sample a volume that wraps on each axis. */
export function cloudGrainCPU(p /* Continuous sample position in lattice coordinates. */) {
  bytes ??= makeCloudNoise();
  const c = p.map(Math.floor); // Integer origin of the cell surrounding the sample.
  const f = p.map(
    (
      v /* Coordinate before removing the cell origin. */,
      i /* Axis of the interpolation weight. */,
    ) => v - c[i],
  ); // Interpolation weights along the three axes.
  let result = 0; // Accumulate contributions from the eight cell corners.
  for (let z = 0; /* Index into `bytes` during this pass. */ z < 2; z++) {
    for (let y = 0; /* Index into `bytes` during this pass. */ y < 2; y++) {
      for (let x = 0; /* Index into `bytes` during this pass. */ x < 2; x++) {
        result +=
          (bytes[((c[0] + x) & 31) + (((c[1] + y) & 31) << 5) + (((c[2] + z) & 31) << 10)] / 255) *
          (x ? f[0] : 1 - f[0]) *
          (y ? f[1] : 1 - f[1]) *
          (z ? f[2] : 1 - f[2]);
      }
    }
  }
  return result;
}
/** Pack consecutive Z slices into an eight-column image. */
export function noiseAtlasData() {
  const side = 32; // Width and height of one Z slice in pixels.
  const columns = 8; // Slices packed across each atlas row.
  const rows = 4; // Rows required for all 32 depth slices.
  const data = makeCloudNoise(); // One unsigned byte per voxel, X varying fastest.
  const image = new Uint8ClampedArray(side * columns * side * rows * 4); // RGBA buffer for the flattened noise volume.
  for (let z = 0; /* Index into `data` during this pass. */ z < 32; z++) {
    for (let y = 0; /* Index into `data` during this pass. */ y < 32; y++) {
      for (let x = 0; /* Index into `data` during this pass. */ x < 32; x++) {
        const px = (z % columns) * side + x; // Horizontal pixel within the atlas.
        const py = Math.floor(z / columns) * side + y; // Vertical pixel within the atlas.
        const dst = (py * (side * columns) + px) * 4; // Byte offset of the destination red channel.
        const v = data[x + y * 32 + z * 32 * 32]; // Copy one voxel into all three colour channels.
        image[dst] = image[dst + 1] = image[dst + 2] = v;
        image[dst + 3] = 255;
      }
    }
  }
  return {width: 256, height: 128, data: image};
}
