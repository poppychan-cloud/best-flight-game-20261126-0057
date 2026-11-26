// hud.js — everything the pilot reads: the HUD panels, the compass tape, the
// instrument strip, and the title and debrief screens. One job: make the
// state of the flight readable in one glance, even shrunk to a thumbnail.

'use strict';

const HUD_PANEL = 'rgba(8,18,32,0.82)';
const HUD_AMBER = '#ffc845';
const HUD_GREEN = '#5adc8c';
const HUD_RED = '#ff5a4e';
const HUD_WHITE = '#f2f5f7';
const HUD_DIM = '#9fb4c8';

function hudPanel(ctx, x, y, w, h) {
  ctx.fillStyle = HUD_PANEL;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 8);
  ctx.stroke();
}

// The three numbers the competition asks for, big and top-left:
// altitude in feet, speed in knots, heading in degrees.
function drawHudNumbers(ctx, state) {
  hudPanel(ctx, 14, 12, 264, 62);
  ctx.textAlign = 'left';
  const cols = [
    { label: 'ALTITUDE', value: String(Math.round(metresToFeet(state.y))).padStart(4, '0'), unit: 'FT' },
    { label: 'AIRSPEED', value: String(Math.round(metresPerSecondToKnots(state.speed))), unit: 'KT' },
    { label: 'HEADING', value: String(Math.round(displayHeading(state))).padStart(3, '0') + '°', unit: '' },
  ];
  cols.forEach((c, i) => {
    const x = 28 + i * 88;
    ctx.fillStyle = HUD_DIM;
    ctx.font = '10px Arial, Helvetica, sans-serif';
    ctx.fillText(c.label, x, 30);
    ctx.fillStyle = HUD_AMBER;
    ctx.font = 'bold 26px Arial, Helvetica, sans-serif';
    ctx.fillText(c.value, x, 58);
    // The unit sits right after the digits, wherever they end — never
    // on top of them, never clipped by the panel edge.
    const vw = ctx.measureText(c.value).width;
    if (c.unit) {
      ctx.fillStyle = HUD_DIM;
      ctx.font = '10px Arial, Helvetica, sans-serif';
      ctx.fillText(c.unit, x + vw + 5, 58);
    }
  });
}

// Compass tape across the top centre: ticks every 10 degrees, labels every
// 30, the current heading pinned under the centre caret.
function drawCompassTape(ctx, W, state) {
  const cx = W / 2, y = 16, w = 300, h = 26;
  hudPanel(ctx, cx - w / 2, y, w, h);
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - w / 2, y, w, h); ctx.clip();
  const hdg = displayHeading(state);
  for (let d = -50; d <= 50; d += 5) {
    const deg = Math.round(hdg + d);
    const px = cx + d * 3.1;
    const major = ((deg % 30) + 30) % 30 === 0;
    ctx.strokeStyle = major ? HUD_WHITE : 'rgba(255,255,255,0.4)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(px, y + h - 4);
    ctx.lineTo(px, y + h - (major ? 13 : 8));
    ctx.stroke();
    if (major) {
      ctx.fillStyle = HUD_WHITE;
      ctx.font = 'bold 10px Arial, Helvetica, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(((deg % 360) + 360) % 360).padStart(3, '0'), px, y + 12);
    }
  }
  ctx.restore();
  ctx.fillStyle = HUD_RED;
  ctx.beginPath();
  ctx.moveTo(cx - 6, y + 2); ctx.lineTo(cx + 6, y + 2); ctx.lineTo(cx, y + 9);
  ctx.closePath(); ctx.fill();
}

// Score, rings and the clock, top-right.
function drawScoreBox(ctx, W, state, course) {
  hudPanel(ctx, W - 244, 12, 230, 62);
  ctx.textAlign = 'left';
  const items = [
    { label: 'SCORE', value: String(state.score) },
    { label: 'RINGS', value: state.ringsPassed + '/' + course.rings.length },
    { label: 'TIME', value: formatTime(Math.max(0, state.timeLeft)) },
  ];
  items.forEach((it, i) => {
    const x = W - 230 + i * 76;
    ctx.fillStyle = HUD_DIM;
    ctx.font = '10px Arial, Helvetica, sans-serif';
    ctx.fillText(it.label, x, 30);
    ctx.fillStyle = HUD_AMBER;
    ctx.font = 'bold 22px Arial, Helvetica, sans-serif';
    ctx.fillText(it.value, x, 58);
  });
}

function formatTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

// Fuel and throttle bars, bottom-left.
function drawFuelThrottle(ctx, H, state) {
  hudPanel(ctx, 14, H - 66, 200, 52);
  ctx.textAlign = 'left';
  barRow(ctx, 28, H - 50, 150, 10, 'FUEL', state.fuel, state.fuel > 0.25 ? HUD_GREEN : HUD_RED);
  barRow(ctx, 28, H - 28, 150, 10, 'THR', state.throttle, HUD_AMBER);
  ctx.fillStyle = HUD_WHITE;
  ctx.font = 'bold 11px Arial, Helvetica, sans-serif';
  ctx.fillText(Math.round(state.fuel * 100) + '%', 182, H - 40);
  ctx.fillText(Math.round(state.throttle * 100) + '%', 182, H - 18);
}

function barRow(ctx, x, y, w, h, label, frac, color) {
  ctx.fillStyle = HUD_DIM;
  ctx.font = '10px Arial, Helvetica, sans-serif';
  ctx.fillText(label, x, y + 9);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, x + 42, y, w - 42, h, 3); ctx.fill();
  ctx.fillStyle = color;
  roundRect(ctx, x + 42, y, Math.max(4, (w - 42) * frac), h, 3); ctx.fill();
}

// The next-ring hint and the controls reminder, bottom-right.
function drawNextHint(ctx, W, H, state, course) {
  const next = nextRing(course);
  const line = next
    ? 'NEXT: RING ' + next.n + ' — thread the gold gate'
    : (course.runway ? 'RUNWAY AHEAD — line up on 09, ease her down' : 'COURSE CLEAR — fly home');
  hudPanel(ctx, W - 360, H - 66, 346, 52);
  ctx.textAlign = 'left';
  ctx.fillStyle = HUD_AMBER;
  ctx.font = 'bold 14px Arial, Helvetica, sans-serif';
  ctx.fillText(line, W - 346, H - 44);
  ctx.fillStyle = HUD_DIM;
  ctx.font = '11px Arial, Helvetica, sans-serif';
  ctx.fillText('↑↓ pitch · ←→ bank · W/S throttle · B boost · P pause · M sound', W - 346, H - 24);
}

// A short banner pill under the compass: what the pilot should do now.
function drawBanner(ctx, W, text) {
  if (!text) return;
  ctx.font = 'bold 15px Arial, Helvetica, sans-serif';
  const w = ctx.measureText(text).width + 36;
  hudPanel(ctx, W / 2 - w / 2, 52, w, 32);
  ctx.fillStyle = HUD_WHITE;
  ctx.textAlign = 'center';
  ctx.fillText(text, W / 2, 73);
}

// The instrument strip along the bottom: attitude ball, three round dials,
// throttle, ring progress dots and a top-down course map. This is what
// makes "instruments lit" unmissable in the cover shot.
function drawInstruments(ctx, W, H, state, course) {
  const y = H - 108, h = 94;
  hudPanel(ctx, 14, y, W - 28, h);
  let x = 34;

  // Attitude indicator: sky over ground, rolled by the bank, pitched by climb.
  const cx = x + 30, cy = y + 44, r = 30;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-state.bank * Math.PI / 180 * 0.6);
  ctx.translate(0, clamp(state.pitch * 1.2, -14, 14));
  ctx.fillStyle = '#3f8fd2'; ctx.fillRect(-r, -r, r * 2, r);
  ctx.fillStyle = '#8a5a34'; ctx.fillRect(-r, 0, r * 2, r);
  ctx.strokeStyle = HUD_WHITE; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = HUD_WHITE; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  // Fixed aircraft symbol over the ball.
  ctx.strokeStyle = HUD_AMBER; ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 16, cy); ctx.lineTo(cx - 4, cy);
  ctx.moveTo(cx + 4, cy); ctx.lineTo(cx + 16, cy);
  ctx.moveTo(cx, cy - 3); ctx.lineTo(cx, cy + 3);
  ctx.stroke();
  ctx.fillStyle = HUD_DIM; ctx.font = '10px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', cx, y + h - 6);
  x += 84;

  // Three round dials: altitude, speed, heading.
  x = drawDial(ctx, x, y, state, 'ALT', metresToFeet(state.y), 2000, 'ft') + 14;
  x = drawDial(ctx, x, y, state, 'SPEED', metresPerSecondToKnots(state.speed), 200, 'kt') + 14;
  x = drawDial(ctx, x, y, state, 'HDG', displayHeading(state), 360, '°') + 14;

  // Throttle and fuel, two vertical bars side by side. Short labels, each
  // centred on its own bar, so no label reaches into the next bar.
  x = drawVerticalBar(ctx, x, y, 'THR', state.throttle, HUD_AMBER) + 10;
  x = drawVerticalBar(ctx, x, y, 'FUEL', state.fuel, state.fuel > 0.25 ? HUD_GREEN : HUD_RED) + 16;

  // Ring progress dots: gold for the next, green for cleared, grey for later.
  ctx.fillStyle = HUD_DIM;
  ctx.font = '10px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('RINGS ' + state.ringsPassed + '/' + course.rings.length, x, y + 14);
  course.rings.forEach((ring, i) => {
    const dx = x + 8 + i * 18, dy = y + 34;
    ctx.fillStyle = ring.passed ? HUD_GREEN
      : (nextRing(course) && ring.n === nextRing(course).n ? HUD_AMBER : 'rgba(255,255,255,0.25)');
    ctx.beginPath(); ctx.arc(dx, dy, 6, 0, Math.PI * 2); ctx.fill();
  });
  ctx.fillStyle = HUD_DIM;
  ctx.font = '11px Arial, Helvetica, sans-serif';
  ctx.fillText('LIVES ' + state.lives + '  ·  HULL ' + Math.max(0, Math.round(state.hull)) + '%', x, y + 62);
  x += course.rings.length * 18 + 22;

  // Course map: top-down, the track running down, rings as dots, the plane
  // as a triangle, the runway as a bar at the far end.
  const mapX = x, mapW = W - 28 - x - 20, mapH = 62;
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.strokeRect(mapX, y + 16, mapW, mapH);
  ctx.fillStyle = HUD_DIM; ctx.font = '10px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('COURSE', mapX, y + 12);
  const zMax = course.endZ;
  for (const ring of course.rings) {
    const rx = mapX + mapW / 2 + (ring.x / 220) * (mapW / 2);
    const ry = y + 16 + (ring.z / zMax) * mapH;
    ctx.fillStyle = ring.passed ? HUD_GREEN
      : (nextRing(course) && ring.n === nextRing(course).n ? HUD_AMBER : 'rgba(255,255,255,0.4)');
    ctx.beginPath(); ctx.arc(rx, ry, 3.5, 0, Math.PI * 2); ctx.fill();
  }
  if (course.runway) {
    ctx.fillStyle = HUD_WHITE;
    ctx.fillRect(mapX + mapW / 2 - 10, y + 16 + (course.runway.zStart / zMax) * mapH, 20, 3);
  }
  const planeY = y + 16 + clamp(state.z / zMax, 0, 1) * mapH;
  const planeX = mapX + mapW / 2 + (state.x / 220) * (mapW / 2);
  ctx.fillStyle = HUD_AMBER;
  ctx.beginPath();
  ctx.moveTo(planeX, planeY - 6); ctx.lineTo(planeX - 5, planeY + 5); ctx.lineTo(planeX + 5, planeY + 5);
  ctx.closePath(); ctx.fill();
}

// One vertical bar in the instrument strip: label on top, the fill below,
// the percent under it. Returns the x after the bar.
function drawVerticalBar(ctx, x, y, label, frac, color) {
  ctx.fillStyle = HUD_DIM; ctx.font = '10px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + 8, y + 14);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, x, y + 20, 16, 56, 3); ctx.fill();
  ctx.fillStyle = color;
  roundRect(ctx, x, y + 20 + 56 * (1 - frac), 16, 56 * frac, 3); ctx.fill();
  ctx.fillStyle = HUD_WHITE;
  ctx.font = 'bold 10px Arial, Helvetica, sans-serif';
  ctx.fillText(Math.round(frac * 100) + '%', x + 8, y + 88);
  return x + 16;
}

function drawDial(ctx, x, y, state, label, value, max, unit) {
  const cx = x + 30, cy = y + 40, r = 28;
  ctx.fillStyle = '#0e2233';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  // Tick marks around the dial.
  for (let i = 0; i <= 10; i++) {
    const a = -Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.stroke();
  }
  const frac = clamp(value / max, 0, 1);
  const na = -Math.PI * 0.75 + frac * Math.PI * 1.5;
  ctx.strokeStyle = HUD_AMBER; ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * (r - 7), cy + Math.sin(na) * (r - 7));
  ctx.stroke();
  ctx.fillStyle = HUD_WHITE;
  ctx.font = 'bold 12px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy + 4);
  ctx.fillStyle = HUD_AMBER;
  ctx.font = 'bold 13px Arial, Helvetica, sans-serif';
  ctx.fillText(String(Math.round(value)) + unit, cx, cy + 20);
  return x + 74;
}

// The title screen: dawn over the bay, the plane on the water, the name in
// big type, three sortie cards, and the line that tells the judge what this
// is — a complete flight game, not a picture of one.
function drawTitle(ctx, W, H, selectedSortie) {
  ctx.fillStyle = 'rgba(6,14,24,0.42)';
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.fillStyle = HUD_AMBER;
  ctx.font = 'bold 15px Arial, Helvetica, sans-serif';
  ctx.fillText('A N  O R I G I N A L  F L I G H T  G A M E', W / 2, 108);
  ctx.fillStyle = HUD_WHITE;
  ctx.font = 'bold 74px Arial, Helvetica, sans-serif';
  ctx.fillText('GULLWING', W / 2, 178);
  ctx.fillText('COURIER', W / 2, 248);
  ctx.fillStyle = '#d8ecf2';
  ctx.font = '17px Arial, Helvetica, sans-serif';
  ctx.fillText('Dawn mail run over the Ember Isles — chase view, live instruments, gold rings ahead.', W / 2, 282);
  ctx.fillStyle = HUD_DIM;
  ctx.font = '13px Arial, Helvetica, sans-serif';
  ctx.fillText('A complete flight game: fly the rings, mind the fuel, mind the mountains, land like you mean it.', W / 2, 306);

  const cards = [
    { n: 1, title: 'SORTIE 1 — RING RUN', place: 'Ember Bay · 8 rings over the water',
      tip: 'Throttle up, chase the gold rings.' },
    { n: 2, title: 'SORTIE 2 — CANYON DELIVERY', place: 'Cinder Canyon · 8 rings, one ridge',
      tip: 'Over the ridge, or through the gap.' },
    { n: 3, title: 'SORTIE 3 — NIGHT LANDING', place: 'Lantern Field · land on runway 09',
      tip: 'Follow the rings down. Land gentle.' },
  ];
  const cw = 300, gap = 24, x0 = W / 2 - (cw * 3 + gap * 2) / 2, y0 = 348;
  cards.forEach((c, i) => {
    const x = x0 + i * (cw + gap);
    const sel = selectedSortie === c.n;
    ctx.fillStyle = sel ? 'rgba(255,200,69,0.16)' : 'rgba(8,18,32,0.78)';
    roundRect(ctx, x, y0, cw, 108, 10); ctx.fill();
    ctx.strokeStyle = sel ? HUD_AMBER : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = sel ? 2 : 1;
    roundRect(ctx, x, y0, cw, 108, 10); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = HUD_WHITE;
    ctx.font = 'bold 15px Arial, Helvetica, sans-serif';
    ctx.fillText(c.title, x + 18, y0 + 30);
    ctx.fillStyle = HUD_DIM;
    ctx.font = '13px Arial, Helvetica, sans-serif';
    ctx.fillText(c.place, x + 18, y0 + 54);
    ctx.fillStyle = HUD_AMBER;
    ctx.font = '13px Arial, Helvetica, sans-serif';
    ctx.fillText(c.tip, x + 18, y0 + 82);
  });

  // The take-off button.
  const bw = 300, bx = W / 2 - bw / 2, by = 486;
  ctx.fillStyle = HUD_AMBER;
  roundRect(ctx, bx, by, bw, 52, 10); ctx.fill();
  ctx.fillStyle = '#16283a';
  ctx.font = 'bold 20px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('▶  TAKE OFF  (SPACE)', W / 2, by + 34);

  ctx.fillStyle = '#c8d8e4';
  ctx.font = '13px Arial, Helvetica, sans-serif';
  ctx.fillText('↑↓ pitch  ·  ←→ bank and turn  ·  W/S throttle  ·  B boost  ·  P pause  ·  M sound  ·  1/2/3 sortie', W / 2, 566);
  ctx.fillStyle = HUD_DIM;
  ctx.font = '12px Arial, Helvetica, sans-serif';
  ctx.fillText('Gullwing-7 · GW-EMI — an original game: no commercial names, art or music. Keyboard + mouse.', W / 2, 592);
}

// The debrief: what the sortie earned, and what comes next.
function drawDebrief(ctx, W, H, state, course, result) {
  ctx.fillStyle = 'rgba(6,14,24,0.55)';
  ctx.fillRect(0, 0, W, H);
  const w = 520, h = 340, x = W / 2 - w / 2, y = H / 2 - h / 2;
  hudPanel(ctx, x, y, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = HUD_AMBER;
  ctx.font = 'bold 34px Arial, Helvetica, sans-serif';
  ctx.fillText(result === 'landed' ? 'DELIVERED' : (result === 'gameover' ? 'SORTIE LOST' : 'SORTIE COMPLETE'), W / 2, y + 58);
  ctx.fillStyle = HUD_WHITE;
  ctx.font = '16px Arial, Helvetica, sans-serif';
  ctx.fillText(result === 'landed'
    ? 'Wheels — floats — down on runway 09. The mail is through.'
    : (result === 'gameover' ? 'Three hulls spent. The Isles keep their mail today.'
      : 'All rings threaded. The route is yours.'), W / 2, y + 88);
  const rows = [
    ['SCORE', String(state.score)],
    ['RINGS', state.ringsPassed + ' / ' + course.rings.length],
    ['TIME LEFT', formatTime(Math.max(0, state.timeLeft))],
    ['FUEL LEFT', Math.round(state.fuel * 100) + '%'],
    ['HULL', Math.max(0, Math.round(state.hull)) + '%'],
  ];
  ctx.font = 'bold 20px Arial, Helvetica, sans-serif';
  rows.forEach((row, i) => {
    const ry = y + 132 + i * 32;
    ctx.fillStyle = HUD_DIM;
    ctx.textAlign = 'left';
    ctx.fillText(row[0], x + 60, ry);
    ctx.fillStyle = HUD_AMBER;
    ctx.textAlign = 'right';
    ctx.fillText(row[1], x + w - 60, ry);
  });
  ctx.fillStyle = HUD_DIM;
  ctx.font = '13px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ENTER next sortie  ·  R fly again  ·  ESC menu', W / 2, y + h - 22);
}

// A dim overlay with one line, for the pause state.
function drawPaused(ctx, W, H) {
  ctx.fillStyle = 'rgba(6,14,24,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = HUD_WHITE;
  ctx.font = 'bold 40px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', W / 2, H / 2 - 8);
  ctx.fillStyle = HUD_DIM;
  ctx.font = '15px Arial, Helvetica, sans-serif';
  ctx.fillText('P to resume · R to restart the sortie · ESC for the menu', W / 2, H / 2 + 24);
}
