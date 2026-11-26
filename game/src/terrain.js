// terrain.js — the world under the plane: seeded randomness, the ground itself,
// and everything the camera sees (sky, ridges, fields, water, clouds).
// One job: given a seed and a sortie kind, make a place that reads at a glance.

'use strict';

// Deterministic random: the same seed always deals the same world, so a
// screenshot taken twice is the same screenshot.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A smooth 2D value-noise field from a hashed grid. Cheap, stable, and good
// enough for rolling ground — no library, no texture files.
function hash2(ix, iz, seed) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 974634211) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296);
}
function smooth(t) { return t * t * (3 - 2 * t); }
function noise2(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = smooth(x - ix), fz = smooth(z - iz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return (a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz) * 2 - 1;
}

// The ground-height function for one sortie. kind is 'bay', 'canyon' or
// 'night'. Returns groundHeight(x, z) in metres; water sits at y = 0.
function makeGroundHeight(seed, kind) {
  const rng = mulberry32(seed);
  const islands = [];
  for (let i = 0; i < 9; i++) {
    islands.push({
      x: (rng() - 0.5) * 900, z: 250 + rng() * 2400,
      r: 90 + rng() * 150, h: 26 + rng() * 60,
    });
  }
  const ridgeZ = 1500 + rng() * 500; // the ridge that crosses the canyon course
  const ridgeH = 60 + rng() * 30;

  function gauss(d, r) { const q = d / r; return Math.exp(-q * q); }

  return function groundHeight(x, z) {
    let h = noise2(x * 0.008, z * 0.008, seed) * 14 +
            noise2(x * 0.03, z * 0.03, seed + 5) * 3.5;
    if (kind === 'bay') {
      // The bay is flat water; only the islands rise. The relief noise
      // applies to island ground alone, so the sea stays one calm sheet
      // and the islands read as islands, not as a quilt of green.
      h = -7;
      for (const isl of islands) {
        const dx = x - isl.x, dz = z - isl.z;
        h += isl.h * gauss(Math.sqrt(dx * dx + dz * dz), isl.r);
      }
      if (h > 0) h += noise2(x * 0.02, z * 0.02, seed) * 4;
    } else if (kind === 'canyon') {
      h += 6;
      const ax = Math.abs(x);
      if (ax > 130) h += Math.min(170, (ax - 130) * 1.1); // the canyon walls
      h += ridgeH * gauss(z - ridgeZ, 130); // the ridge across the course
    } else { // night: low fields, gentle hills, a flat strip for the runway
      h += 2 + noise2(x * 0.02, z * 0.02, seed + 9) * 5;
      if (Math.abs(x) < 26 && z > 2300) h = 1; // the runway table stays flat
    }
    return h;
  };
}

// Sky palettes, one per sortie. The cover uses the morning bay: bright,
// high-contrast, readable when shrunk to a thumbnail.
const PALETTES = {
  bay: {
    skyTop: '#2e6cb0', skyMid: '#7fb6d9', horizon: '#d8ecf2',
    sun: '#fff3c4', sunCore: '#ffffff', sea: '#3a8fb0', seaDeep: '#2a6f8f',
    field: ['#5f9a4e', '#74a854', '#55854a', '#9aa55e'], sand: '#d9c48a',
    rock: '#8d8578', snow: '#f4f7f8', cloud: 'rgba(255,255,255,0.92)',
  },
  canyon: {
    skyTop: '#6d4a7d', skyMid: '#c97e4e', horizon: '#f2b25c',
    sun: '#ffd98a', sunCore: '#fff6d8', sea: '#7a5a40', seaDeep: '#5d4430',
    field: ['#a9804e', '#b98d55', '#96683e', '#c49a5e'], sand: '#d9b078',
    rock: '#9a6a44', snow: '#cbb28a', cloud: 'rgba(255,240,220,0.9)',
  },
  night: {
    skyTop: '#0a0f24', skyMid: '#1b2a4a', horizon: '#31456b',
    sun: '#e8eefc', sunCore: '#ffffff', sea: '#16283e', seaDeep: '#0f1e30',
    field: ['#2c4a34', '#35583c', '#243d2c', '#3d5a3a'], sand: '#4a4436',
    rock: '#2e2a26', snow: '#8a93a8', cloud: 'rgba(200,210,235,0.55)',
  },
};

// The camera: where the eye sits behind the plane, and the projection that
// turns world metres into screen pixels. f is the focal length in pixels.
function makeView(W, H, plane, headingDeg) {
  const hdg = headingDeg * Math.PI / 180;
  return {
    W, H, cx: W / 2, horizonY: H * 0.42, f: H * 1.05,
    camX: plane.x * 0.85, camY: plane.y + 4.5, camZ: plane.z - 24,
    heading: hdg, sinH: Math.sin(hdg), cosH: Math.cos(hdg),
  };
}

// Project a world point into screen space. Returns null when behind the eye.
function project(view, x, y, z) {
  let dx = x - view.camX;
  let dz = z - view.camZ;
  // Rotate by the heading so the view turns with the plane.
  const rx = dx * view.cosH - dz * view.sinH;
  const rz = dx * view.sinH + dz * view.cosH;
  dx = rx; dz = rz;
  if (dz < 3) return null;
  const s = view.f / dz;
  return { sx: view.cx + dx * s, sy: view.horizonY - (y - view.camY) * s, s, dz };
}

function drawSky(ctx, W, H, palette, sunX, sunY, night, seed) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.55);
  g.addColorStop(0, palette.skyTop);
  g.addColorStop(0.62, palette.skyMid);
  g.addColorStop(1, palette.horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H * 0.62);

  // Sun or moon: a soft glow and a hard core, fixed in the sky per sortie.
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 90);
  glow.addColorStop(0, palette.sunCore);
  glow.addColorStop(0.25, palette.sun);
  glow.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(sunX, sunY, 90, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = palette.sunCore;
  ctx.beginPath(); ctx.arc(sunX, sunY, 17, 0, Math.PI * 2); ctx.fill();

  if (night) {
    const rng = mulberry32(seed + 77);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 70; i++) {
      const sx = rng() * W, sy = rng() * H * 0.34, r = rng() * 1.3 + 0.4;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// Three distant ridge layers, jagged silhouettes with snow on the tallest
// peaks. They slide sideways with the heading: the parallax sells the turn.
function drawMountains(ctx, view, seed, night) {
  const layers = [
    { z: 2400, h: 200, color: '#5d7391', snow: true, par: 0.35 },
    { z: 1700, h: 160, color: '#7488a6', snow: true, par: 0.6 },
    { z: 1100, h: 130, color: '#8ba0b8', snow: false, par: 0.9 },
  ];
  for (const L of layers) {
    const shift = -view.heading * 420 * L.par;
    ctx.fillStyle = night ? '#1a2438' : L.color;
    ctx.beginPath();
    ctx.moveTo(-20, view.horizonY + 2);
    let x = -20;
    while (x < view.W + 20) {
      const peak = noise2(x * 0.004 + L.z, L.z, seed + L.z) * L.h;
      const px = x + shift * 0.2;
      ctx.lineTo(px, view.horizonY - Math.max(8, peak));
      x += 46;
    }
    ctx.lineTo(view.W + 20, view.horizonY + 2);
    ctx.closePath();
    ctx.fill();
    // Snow caps: small white triangles on the highest points of this ridge.
    if (L.snow) {
      ctx.fillStyle = night ? '#3a4763' : '#f4f7f8';
      let sx = 30;
      while (sx < view.W) {
        const peak = noise2(sx * 0.004 + L.z, L.z, seed + L.z) * L.h;
        if (peak > L.h * 0.62) {
          const px = sx + shift * 0.2;
          ctx.beginPath();
          ctx.moveTo(px - 13, view.horizonY - peak + 14);
          ctx.lineTo(px, view.horizonY - peak);
          ctx.lineTo(px + 13, view.horizonY - peak + 14);
          ctx.closePath(); ctx.fill();
        }
        sx += 46;
      }
    }
  }
}

// The ground itself: a projected grid of quads, far to near, coloured by
// what is there — water, sand, patchwork fields, rock, snow.
function drawGround(ctx, view, course, palette) {
  const groundHeight = course.groundHeight;
  const rowStep = 34, colStep = 36;
  const zStart = view.camZ + 70, zEnd = view.camZ + 980;
  for (let z = zEnd; z > zStart; z -= rowStep) {
    for (let x = -420; x < 420; x += colStep) {
      const p00 = project(view, x, groundHeight(x, z), z);
      const p10 = project(view, x + colStep, groundHeight(x + colStep, z), z);
      const p11 = project(view, x + colStep, groundHeight(x + colStep, z + rowStep), z + rowStep);
      const p01 = project(view, x, groundHeight(x, z + rowStep), z + rowStep);
      if (!p00 || !p10 || !p11 || !p01) continue;
      const cxm = x + colStep / 2, czm = z + rowStep / 2;
      const h = groundHeight(cxm, czm);
      ctx.fillStyle = groundColor(h, cxm, czm, course, palette);
      ctx.beginPath();
      ctx.moveTo(p00.sx, p00.sy); ctx.lineTo(p10.sx, p10.sy);
      ctx.lineTo(p11.sx, p11.sy); ctx.lineTo(p01.sx, p01.sy);
      ctx.closePath(); ctx.fill();
    }
  }
}

function groundColor(h, x, z, course, palette) {
  if (course.kind === 'bay' && h < 0.5) {
    // Water: two blues shimmering with the distance from the eye.
    const shimmer = hash2(Math.floor(x / 60), Math.floor(z / 60), 31);
    return shimmer > 0.5 ? palette.sea : palette.seaDeep;
  }
  if (h > 105) return palette.snow;
  if (h > 62) return palette.rock;
  if (course.kind === 'bay' && h < 3.5) return palette.sand; // the shoreline
  // Patchwork fields: the cell's hash picks one of four crop colours.
  const cell = hash2(Math.floor(x / 110), Math.floor(z / 110), 17);
  const idx = Math.min(3, Math.floor(cell * 4));
  return palette.field[idx];
}

// Clouds: seeded soft ellipses at fixed world spots, drawn far to near.
function drawClouds(ctx, view, seed, palette, night) {
  const rng = mulberry32(seed + 41);
  const clouds = [];
  for (let i = 0; i < 14; i++) {
    clouds.push({
      x: (rng() - 0.5) * 900, y: 150 + rng() * 130, z: view.camZ + 250 + rng() * 900,
      rx: 26 + rng() * 42, ry: 7 + rng() * 8,
    });
  }
  clouds.sort((a, b) => b.z - a.z);
  ctx.fillStyle = palette.cloud;
  for (const c of clouds) {
    const p = project(view, c.x, c.y, c.z);
    if (!p) continue;
    const rx = c.rx * p.s, ry = c.ry * p.s;
    if (rx < 2) continue;
    ctx.globalAlpha = night ? 0.35 : 0.85;
    ctx.beginPath();
    ctx.ellipse(p.sx, p.sy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(p.sx - rx * 0.5, p.sy + ry * 0.4, rx * 0.6, ry * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(p.sx + rx * 0.5, p.sy + ry * 0.3, rx * 0.55, ry * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
