// rings.js — the courses: where the gold rings hang, which one is next,
// whether the plane threaded it, and where the runway waits at the end.
// One job: the race itself, as data the renderer and the physics both read.

'use strict';

// A course is the whole sortie: its kind, its seed, its rings, its time
// limit, where the plane starts, and what the ground does underneath it.
function buildCourse(sortieId, seed) {
  const rng = mulberry32(seed + sortieId * 13);
  const kind = sortieId === 1 ? 'bay' : (sortieId === 2 ? 'canyon' : 'night');
  const groundHeight = makeGroundHeight(seed, kind);
  const rings = [];
  const count = 8;

  if (sortieId === 1) {
    // Ring Run over Ember Bay: eight gold rings strung down the bay, weaving
    // between the islands, climbing gently as the course goes on.
    let z = 420, y = 120;
    for (let i = 0; i < count; i++) {
      const x = (rng() - 0.5) * 150;
      y = Math.min(210, Math.max(70, y + (rng() - 0.45) * 46));
      rings.push({ n: i + 1, x, y, z, r: 26, passed: false });
      z += 330 + rng() * 90;
    }
  } else if (sortieId === 2) {
    // Canyon Delivery: the rings thread the canyon, one of them through the
    // gap in the ridge that crosses the course, the last above the strip.
    let z = 380, y = 90;
    for (let i = 0; i < count; i++) {
      const x = (rng() - 0.5) * 110;
      y = Math.min(150, Math.max(55, y + (rng() - 0.5) * 36));
      rings.push({ n: i + 1, x, y, z, r: 24, passed: false });
      z += 300 + rng() * 80;
    }
    // The ridge gap: ring 5 sits in the one low pass through the ridge.
    rings[4].y = 118; rings[4].x = 0; rings[4].r = 22;
  } else {
    // Night Landing: six rings guide the descent, then the runway takes over.
    let z = 380, y = 190;
    for (let i = 0; i < 6; i++) {
      const x = (rng() - 0.5) * 80;
      y = Math.max(45, y - 24 - rng() * 12);
      rings.push({ n: i + 1, x, y, z, r: 25, passed: false });
      z += 300 + rng() * 60;
    }
  }

  const course = {
    sortieId, kind, seed, rings, groundHeight,
    timeLimit: sortieId === 3 ? 240 : 180,
    startX: 0, startAlt: sortieId === 3 ? 190 : 120, startZ: 0,
    runway: null, endZ: rings[rings.length - 1].z + 420,
  };
  if (sortieId === 3) {
    course.runway = { x: 0, zStart: 2450, zEnd: 2850, halfWidth: 16, elevation: 1 };
  }
  if (sortieId === 2) {
    course.runway = { x: 0, zStart: 2750, zEnd: 3050, halfWidth: 20, elevation: 6 };
  }
  return course;
}

// The next ring the plane has not cleared yet, or null when the course is done.
function nextRing(course) {
  for (const r of course.rings) if (!r.passed) return r;
  return null;
}

// Did the plane thread a ring this step? Call after moving, with the
// previous z: a ring counts when the plane crosses its plane inside the hoop.
function checkRingPass(state, prevZ, course) {
  for (const r of course.rings) {
    if (r.passed) continue;
    if (prevZ < r.z && state.z >= r.z) {
      const dx = state.x - r.x, dy = state.y - r.y;
      if (dx * dx + dy * dy < r.r * r.r) {
        r.passed = true;
        state.ringsPassed += 1;
        state.score += 100 + Math.round(state.timeLeft);
        state.timeLeft += 8;
        return r;
      }
    }
  }
  return null;
}

// Where the plane respawns after a crash: just behind the last ring it
// cleared, high enough to recover, never inside the ground.
function lastSafeSpot(course, state) {
  let spot = { x: 0, y: course.startAlt, z: course.startZ };
  for (const r of course.rings) {
    if (r.passed) spot = { x: r.x, y: Math.max(r.y + 30, 80), z: r.z - 60 };
  }
  return spot;
}

// The runway, drawn as a lit strip with centreline dashes and edge lights.
// Only the night sortie (and the canyon strip) has one; the bay has water.
function drawRunway(ctx, view, course, night) {
  const rw = course.runway;
  if (!rw) return;
  const y = rw.elevation;
  const corners = [
    project(view, rw.x - rw.halfWidth, y, rw.zStart),
    project(view, rw.x + rw.halfWidth, y, rw.zStart),
    project(view, rw.x + rw.halfWidth, y, rw.zEnd),
    project(view, rw.x - rw.halfWidth, y, rw.zEnd),
  ];
  if (corners.some((c) => !c)) return;
  ctx.fillStyle = night ? '#3a4152' : '#6a6258';
  ctx.beginPath();
  ctx.moveTo(corners[0].sx, corners[0].sy);
  ctx.lineTo(corners[1].sx, corners[1].sy);
  ctx.lineTo(corners[2].sx, corners[2].sy);
  ctx.lineTo(corners[3].sx, corners[3].sy);
  ctx.closePath(); ctx.fill();
  // Centreline dashes, shrinking with distance like the real thing.
  ctx.fillStyle = night ? '#ffe9a8' : '#f2f5f7';
  for (let z = rw.zStart + 20; z < rw.zEnd - 10; z += 55) {
    const a = project(view, rw.x, y + 0.2, z);
    const b = project(view, rw.x, y + 0.2, z + 26);
    if (!a || !b) continue;
    const w = Math.max(1.5, 3.5 * a.s);
    ctx.fillRect(a.sx - w / 2, Math.min(a.sy, b.sy), w, Math.abs(b.sy - a.sy) + 1);
  }
  // Edge lights: amber dots down both sides, and the big "09" at the near end.
  for (let z = rw.zStart; z <= rw.zEnd; z += 60) {
    for (const side of [-1, 1]) {
      const p = project(view, rw.x + side * rw.halfWidth, y + 0.5, z);
      if (!p) continue;
      const r = Math.max(1.6, 3.2 * p.s);
      ctx.fillStyle = night ? '#ffb63d' : '#e8a83d';
      ctx.beginPath(); ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  const num = project(view, rw.x, y + 0.3, rw.zStart + 55);
  if (num && num.s > 0.4) {
    ctx.fillStyle = night ? '#ffffff' : '#f2f5f7';
    ctx.font = 'bold ' + Math.round(26 * num.s) + 'px Arial, Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('09', num.sx, num.sy);
  }
  // PAPI glideslope lights beside the threshold: two red, two white when the
  // approach is on slope — the sight every night landing is judged by.
  if (night) {
    for (let i = 0; i < 4; i++) {
      const p = project(view, rw.x + rw.halfWidth + 6 + i * 5, y + 0.8, rw.zStart + 42);
      if (!p) continue;
      const r = Math.max(2, 4.5 * p.s);
      ctx.fillStyle = i < 2 ? '#ff3b30' : '#ffffff';
      ctx.beginPath(); ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// The rings themselves: gold hoops hanging in the air, the next one glowing
// with its number and distance, cleared ones green and quiet.
function drawRings(ctx, view, course, state) {
  const next = nextRing(course);
  const sorted = course.rings.slice().sort((a, b) => b.z - a.z);
  for (const r of sorted) {
    const p = project(view, r.x, r.y, r.z);
    if (!p || p.dz > 1400) continue;
    const rad = Math.max(2, r.r * p.s);
    const isNext = next && r.n === next.n;
    ctx.lineWidth = Math.max(2, 5 * p.s);
    if (r.passed) {
      ctx.strokeStyle = 'rgba(90,220,140,0.85)';
    } else if (isNext) {
      ctx.strokeStyle = '#ffc845';
      ctx.shadowColor = 'rgba(255,200,69,0.9)';
      ctx.shadowBlur = 18 * p.s;
    } else {
      ctx.strokeStyle = 'rgba(255,200,69,0.55)';
    }
    ctx.beginPath(); ctx.arc(p.sx, p.sy, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur = 0;
    // Inner hoop: the second circle that makes it read as a ring, not a disc.
    ctx.lineWidth = Math.max(1, 2 * p.s);
    ctx.strokeStyle = r.passed ? 'rgba(90,220,140,0.5)' : 'rgba(255,230,160,0.75)';
    ctx.beginPath(); ctx.arc(p.sx, p.sy, rad * 0.72, 0, Math.PI * 2); ctx.stroke();
    // The next ring wears its name and distance, big enough to read small,
    // with a dark outline so it stays readable over white cloud.
    if (isNext && p.dz < 900) {
      const dist = Math.round(p.dz);
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(10,20,32,0.85)';
      ctx.font = 'bold ' + Math.max(13, Math.round(17 * Math.min(1.4, p.s + 0.4))) + 'px Arial, Helvetica, sans-serif';
      ctx.strokeText('RING ' + r.n, p.sx, p.sy - rad - 30);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('RING ' + r.n, p.sx, p.sy - rad - 30);
      ctx.font = Math.max(11, Math.round(13 * Math.min(1.2, p.s + 0.3))) + 'px Arial, Helvetica, sans-serif';
      ctx.strokeText(dist + ' m', p.sx, p.sy - rad - 12);
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText(dist + ' m', p.sx, p.sy - rad - 12);
    }
  }
}
