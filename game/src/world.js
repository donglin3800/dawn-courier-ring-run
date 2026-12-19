// The valley the courier flies: a river bend, patchwork fields, two grass strips
// and a ring course that threads the hills. Everything is a pure function of
// position, so the world is identical on every visit and needs no assets.

export const RUNWAY = { x: 0, z: 0, length: 980, width: 64, heading: 0 };
export const FINAL_STRIP = { x: 2600, z: 9800, length: 860, width: 58, heading: 0.42 };

// Ring centres form a gentle S up the valley, climbing then descending home.
export const RINGS = [
  { x: 60,    y: 150, z: 1500,  r: 58 },
  { x: 520,   y: 210, z: 2350,  r: 56 },
  { x: 1150,  y: 300, z: 3100,  r: 54 },
  { x: 1750,  y: 390, z: 3950,  r: 52 },
  { x: 2050,  y: 470, z: 4900,  r: 50 },
  { x: 1850,  y: 540, z: 5900,  r: 50 },
  { x: 1300,  y: 560, z: 6800,  r: 48 },
  { x: 800,   y: 500, z: 7650,  r: 48 },
  { x: 950,   y: 420, z: 8500,  r: 46 },
  { x: 1600,  y: 330, z: 9200,  r: 46 },
  { x: 2200,  y: 240, z: 9650,  r: 48 },
  { x: 2520,  y: 170, z: 9900,  r: 52 },
];

export const TOWNS = [
  { x: -620, z: 1900, name: 'Millbrook' },
  { x: 1420, z: 4300, name: 'Heronford' },
  { x: 420,  z: 7200, name: 'Lowmarsh' },
  { x: 2950, z: 10400, name: 'Dawnfield' },
];

export function riverX(z) {
  return Math.sin(z * 0.00042) * 620 + Math.sin(z * 0.0011 + 1.7) * 180 - 240;
}

function smoothstep(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Deterministic value noise from integer lattice points.
export function hash2(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function noise(x, z, scale) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

function stripFlatten(x, z, strip) {
  const dx = x - strip.x, dz = z - strip.z;
  const s = Math.sin(strip.heading), c = Math.cos(strip.heading);
  const along = dx * s + dz * c;
  const across = dx * c - dz * s;
  const inside = smoothstep(strip.length / 2 + 260, strip.length / 2, Math.abs(along))
    * smoothstep(strip.width * 4.2, strip.width * 1.4, Math.abs(across));
  return inside;
}

export function groundHeight(x, z) {
  const riverDist = Math.abs(x - riverX(z));
  const valley = smoothstep(240, 1500, riverDist);
  let h = 14
    + noise(x, z, 1500) * 90
    + noise(x + 9000, z - 4000, 620) * 150 * valley
    + noise(x - 3000, z + 7000, 260) * 46 * valley
    + Math.pow(Math.max(0, Math.abs(x - 900) - 1900) / 1600, 2) * 260;
  h -= smoothstep(190, 40, riverDist) * 16; // carve the river bed
  const flat = Math.max(stripFlatten(x, z, RUNWAY), stripFlatten(x, z, FINAL_STRIP));
  return h * (1 - flat) + 8 * flat;
}

export function onStrip(x, z, strip) {
  const dx = x - strip.x, dz = z - strip.z;
  const s = Math.sin(strip.heading), c = Math.cos(strip.heading);
  const along = dx * s + dz * c;
  const across = dx * c - dz * s;
  return Math.abs(along) <= strip.length / 2 && Math.abs(across) <= strip.width / 2;
}

// Field colour for a ground cell: wheat, pasture, plough, woodland, rock, snow.
export function fieldColour(x, z, h) {
  const riverDist = Math.abs(x - riverX(z));
  if (riverDist < 52) return '#4a86a8';
  if (riverDist < 80) return '#c9b183';
  const cell = hash2(Math.floor(x / 240), Math.floor(z / 240));
  if (h > 330) return '#e8edf2';
  if (h > 255) return cell > 0.5 ? '#8b8d90' : '#767c80';
  if (h > 175) return cell > 0.42 ? '#49683f' : '#59784a';
  if (cell < 0.24) return '#d9b45f';
  if (cell < 0.46) return '#86a653';
  if (cell < 0.68) return '#6f9a4e';
  if (cell < 0.84) return '#a98a52';
  return '#7fae5d';
}

export function compass(headingRad) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const deg = ((headingRad * 180 / Math.PI) % 360 + 360) % 360;
  return { deg, name: names[Math.round(deg / 45) % 8] };
}
