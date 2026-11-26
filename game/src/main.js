// main.js — the game itself: boot, the state machine, the frame loop, and
// the one render pass that draws the world, the plane and the instruments.
// One job: turn the other files' pieces into a playable game.

'use strict';

const GAME = {
  canvas: null, ctx: null, W: 1280, H: 720,
  mode: 'title', // title | flying | paused | debrief
  sortieId: 1, seed: 7, course: null, plane: null,
  input: null, sound: null, banner: '', bannerUntil: 0,
  result: '', lastTime: 0, frozen: null,
};

function bootGame() {
  GAME.canvas = document.getElementById('game');
  GAME.ctx = GAME.canvas.getContext('2d');
  GAME.input = newInputState();
  GAME.sound = newSoundBoard();
  attachInput(GAME.input, GAME.canvas);
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  // A screenshot URL freezes one staged frame instead of starting the game.
  const shot = readShotParams();
  if (shot) {
    const staged = applyShot(shot.name, shot.seed);
    if (staged) {
      GAME.frozen = staged;
      GAME.course = staged.course;
      GAME.plane = staged.plane;
      GAME.sortieId = staged.sortieId;
      GAME.seed = staged.seed;
      GAME.banner = staged.banner || '';
      GAME.mode = staged.mode === 'title' ? 'title' : 'flying';
      renderFrame(0);
      window.__shotReady = true;
      document.title = 'Gullwing Courier — shot ' + shot.name;
      // Keep re-rendering the same frozen frame: a late resize or a
      // compositor clear must never leave the screenshot blank.
      requestAnimationFrame(function frozenLoop() { renderFrame(0); requestAnimationFrame(frozenLoop); });
      return;
    }
  }

  startSortie(1, 7);
  GAME.mode = 'title';
  requestAnimationFrame(frame);
}

function resizeCanvas() {
  // Setting width or height resets the canvas to blank, even to the same
  // value — so only touch it when the size actually changes. A resize
  // after a screenshot's single render would otherwise blank the frame.
  if (GAME.canvas.width !== 1280 || GAME.canvas.height !== 720) {
    GAME.canvas.width = 1280;
    GAME.canvas.height = 720;
  }
  GAME.W = 1280; GAME.H = 720;
}

function startSortie(sortieId, seed) {
  GAME.sortieId = sortieId;
  GAME.seed = seed;
  GAME.course = buildCourse(sortieId, seed);
  GAME.plane = newPlaneState(GAME.course);
  GAME.banner = sortieId === 1 ? 'Ring 1 ahead — thread the gold gate'
    : sortieId === 2 ? 'Canyon run — mind the ridge'
    : 'Night landing — follow the rings down';
  GAME.bannerUntil = performance.now() + 5200;
  GAME.result = '';
}

// The frame loop: fixed steps, clamped, so the game plays the same on any
// machine and never spirals after a slow frame.
function frame(now) {
  const dt = Math.min(0.05, (now - GAME.lastTime) / 1000 || 0.016);
  GAME.lastTime = now;
  update(dt, now);
  renderFrame(now / 1000);
  requestAnimationFrame(frame);
}

function update(dt, now) {
  const input = GAME.input;
  const plane = GAME.plane;

  if (wasPressed(input, 'KeyM')) {
    ensureAudio(GAME.sound);
    toggleMute(GAME.sound);
  }

  if (GAME.mode === 'title') {
    if (wasPressed(input, 'Digit1')) GAME.sortieId = 1;
    if (wasPressed(input, 'Digit2')) GAME.sortieId = 2;
    if (wasPressed(input, 'Digit3')) GAME.sortieId = 3;
    if (wasPressed(input, 'Space') || wasPressed(input, 'Enter')) {
      ensureAudio(GAME.sound);
      startSortie(GAME.sortieId, 7 + GAME.sortieId * 3);
      GAME.mode = 'flying';
    }
    return;
  }

  if (GAME.mode === 'debrief') {
    if (wasPressed(input, 'Enter')) {
      const next = GAME.sortieId < 3 ? GAME.sortieId + 1 : 1;
      startSortie(next, 7 + next * 3);
      GAME.mode = 'flying';
    }
    if (wasPressed(input, 'KeyR')) {
      startSortie(GAME.sortieId, GAME.seed);
      GAME.mode = 'flying';
    }
    if (wasPressed(input, 'Escape')) GAME.mode = 'title';
    return;
  }

  if (GAME.mode === 'paused') {
    if (wasPressed(input, 'KeyP') || wasPressed(input, 'Escape')) GAME.mode = 'flying';
    if (wasPressed(input, 'KeyR')) {
      startSortie(GAME.sortieId, GAME.seed);
      GAME.mode = 'flying';
    }
    return;
  }

  // Flying.
  if (wasPressed(input, 'KeyP') || wasPressed(input, 'Escape')) {
    GAME.mode = 'paused';
    return;
  }
  if (wasPressed(input, 'KeyR')) {
    startSortie(GAME.sortieId, GAME.seed);
    return;
  }

  const controls = readControls(input);
  if (controls.boost && plane.boost <= 0 && plane.fuel > 0.05) plane.boost = 2.2;
  const prevZ = plane.z;
  const event = stepFlight(plane, controls, GAME.course, dt);
  const passed = checkRingPass(plane, prevZ, GAME.course);
  if (passed) {
    ringChime(GAME.sound);
    GAME.banner = 'RING ' + passed.n + ' CLEAR — +' + (100 + Math.round(plane.timeLeft)) + ' pts, +8s';
    GAME.bannerUntil = now + 2600;
  }
  const landed = checkLanding(plane, GAME.course);
  if (landed === 'landed') {
    landingJingle(GAME.sound);
    GAME.result = 'landed';
    GAME.mode = 'debrief';
  } else if (event === 'crash') {
    crashThud(GAME.sound);
    GAME.banner = 'HULL HIT — back to the last ring, fly careful';
    GAME.bannerUntil = now + 3000;
  } else if (event === 'gameover') {
    crashThud(GAME.sound);
    GAME.result = 'gameover';
    GAME.mode = 'debrief';
  } else if (event === 'fuel-empty') {
    GAME.banner = 'FUEL EMPTY — gliding now, find water or the strip';
    GAME.bannerUntil = now + 4000;
  }
  if (plane.timeLeft <= 0 && GAME.mode === 'flying') {
    GAME.result = 'complete';
    GAME.mode = 'debrief';
  }
  const next = nextRing(GAME.course);
  if (!next && !GAME.course.runway && GAME.mode === 'flying') {
    GAME.result = 'complete';
    GAME.mode = 'debrief';
  }
  // A course with a runway ends when the plane flies past its far end
  // without landing: the rings are done, the strip is behind it.
  if (!next && GAME.course.runway && plane.z > GAME.course.endZ && GAME.mode === 'flying') {
    GAME.result = 'complete';
    GAME.mode = 'debrief';
  }
  updateEngineSound(GAME.sound, plane.throttle, plane.speed, GAME.mode === 'flying');
}

// One render pass: sky, ridges, ground, clouds, runway, rings, plane,
// then the HUD, the instrument strip and any screen over the top.
function renderFrame(t) {
  const ctx = GAME.ctx, W = GAME.W, H = GAME.H;
  const course = GAME.course, plane = GAME.plane;
  const palette = PALETTES[course.kind];
  const night = course.kind === 'night';

  ctx.clearRect(0, 0, W, H);
  const sunX = course.kind === 'canyon' ? W * 0.78 : W * 0.8;
  const sunY = course.kind === 'canyon' ? H * 0.2 : H * 0.13;
  drawSky(ctx, W, H, palette, sunX, sunY, night, course.seed);

  const view = makeView(W, H, plane, plane.heading);
  drawMountains(ctx, view, course.seed, night);
  drawGround(ctx, view, course, palette);
  drawClouds(ctx, view, course.seed, palette, night);
  // The title screen shows the bare bay, no rings and no runway: the
  // cards and the name are the picture there, not the course.
  if (GAME.mode !== 'title') {
    drawRunway(ctx, view, course, night);
    drawRings(ctx, view, course, plane);
  }

  // The plane, centre-low, banked with the turn, pitched with the climb.
  // On the title screen it sits low over the water, below the cards.
  const planeX = GAME.mode === 'title' ? W / 2 : W / 2 + plane.bank * 0.9;
  const planeY = GAME.mode === 'title' ? H * 0.90 : H * 0.60 + plane.pitch * 0.9;
  const planeScale = GAME.mode === 'title' ? 0.9 : 1.35;
  drawPlane(ctx, planeX, planeY, planeScale, plane.bank, plane.pitch, night, t);

  if (GAME.mode === 'title') {
    drawTitle(ctx, W, H, GAME.sortieId);
    drawHudNumbers(ctx, plane);
    drawFuelThrottle(ctx, H, plane);
    return;
  }

  drawHudNumbers(ctx, plane);
  drawCompassTape(ctx, W, plane);
  drawScoreBox(ctx, W, plane, course);
  // No floating fuel or next-ring panels here: the instrument strip below
  // already carries throttle, fuel, rings and the course map, and the
  // banner above carries the next-ring hint. Floating panels would sit
  // on top of the strip and tangle it.
  drawInstruments(ctx, W, H, plane, course);
  if (GAME.banner && performance.now() < GAME.bannerUntil) {
    drawBanner(ctx, W, GAME.banner);
  } else if (GAME.frozen && GAME.banner) {
    drawBanner(ctx, W, GAME.banner);
  }

  if (GAME.mode === 'paused') drawPaused(ctx, W, H);
  if (GAME.mode === 'debrief') drawDebrief(ctx, W, H, plane, course, GAME.result);
}

document.addEventListener('DOMContentLoaded', bootGame);
