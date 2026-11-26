// shots.js — deterministic screenshots: ?shot=<name>&seed=<n> freezes the
// game into one exact frame, so the same URL always renders the same image.
// One job: the four staged scenes (title, cover, canyon, landing).
// The cover is the entry's face: it must show every checklist item at once.

'use strict';

// Parse the shot request out of the page URL. Returns { name, seed } or null.
function readShotParams() {
  try {
    const q = new URLSearchParams(window.location.search);
    const name = q.get('shot');
    if (!name) return null;
    const seed = parseInt(q.get('seed') || '1', 10);
    return { name, seed: Number.isFinite(seed) ? seed : 1 };
  } catch (e) {
    return null;
  }
}

// Build the frozen world for one shot. Returns everything main.js needs to
// render a single frame: { mode, sortieId, seed, course, plane, banner }.
function applyShot(name, seed) {
  if (name === 'title') {
    const course = buildCourse(1, 7);
    const plane = newPlaneState(course);
    // Parked high over the bay, not at the waterline: the title wants a
    // vista of sea and islands, not a face full of ground.
    plane.y = 55; plane.z = 0; plane.speed = 0; plane.throttle = 0;
    return { mode: 'title', sortieId: 1, seed: 7, course, plane, banner: '' };
  }

  if (name === 'cover') {
    // Sortie 1, ring 2 dead ahead at about 200 m: the plane sits just
    // off the ring's line, low over the bay, instruments lit, score on
    // the board. This is the frame the judge sees first.
    const course = buildCourse(1, 11);
    const plane = newPlaneState(course);
    course.rings[0].passed = true;
    const r2 = course.rings[1];
    plane.x = r2.x - 9; plane.y = r2.y + 5; plane.z = r2.z - 205;
    plane.heading = 3; plane.pitch = 1; plane.bank = 4;
    plane.speed = 78; plane.throttle = 0.68;
    plane.fuel = 0.91; plane.hull = 100; plane.lives = 3;
    plane.score = 1180; plane.ringsPassed = 1; plane.timeLeft = 92;
    return {
      mode: 'frozen', sortieId: 1, seed: 11, course, plane,
      banner: 'Ring 2 ahead — thread the gold gate',
    };
  }

  if (name === 'canyon') {
    // Sortie 2, golden hour: the plane threads the canyon toward ring 5,
    // the one low pass through the ridge, the strip waiting beyond it.
    const course = buildCourse(2, 23);
    const plane = newPlaneState(course);
    for (let i = 0; i < 4; i++) course.rings[i].passed = true;
    const r5 = course.rings[4];
    plane.x = r5.x - 6; plane.y = r5.y + 8; plane.z = r5.z - 185;
    plane.heading = -4; plane.pitch = 2; plane.bank = -6;
    plane.speed = 71; plane.throttle = 0.74;
    plane.fuel = 0.76; plane.hull = 88; plane.lives = 3;
    plane.score = 2310; plane.ringsPassed = 4; plane.timeLeft = 104;
    return {
      mode: 'frozen', sortieId: 2, seed: 23, course, plane,
      banner: 'Ring 5 — the low pass through the ridge',
    };
  }

  if (name === 'landing') {
    // Sortie 3, night: on final for runway 09, the PAPI lights two red and
    // two white, the strip lit, the rings all behind the plane. The plane
    // sits high and LEFT of the centreline, close to the threshold, so the
    // runway, its number and its PAPI lights show BESIDE the plane instead
    // of hiding behind it.
    const course = buildCourse(3, 37);
    const plane = newPlaneState(course);
    for (const r of course.rings) r.passed = true;
    plane.x = -110; plane.y = 80;
    plane.z = course.runway ? course.runway.zStart - 300 : 3950;
    plane.heading = 2; plane.pitch = -3; plane.bank = 1;
    plane.speed = 49; plane.throttle = 0.42;
    plane.fuel = 0.54; plane.hull = 100; plane.lives = 3;
    plane.score = 3120; plane.ringsPassed = 6; plane.timeLeft = 58;
    return {
      mode: 'frozen', sortieId: 3, seed: 37, course, plane,
      banner: 'Final — runway 09, flare and ease her down',
    };
  }

  return null;
}
