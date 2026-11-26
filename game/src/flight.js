// flight.js — the Gullwing-7 floatplane: its state, its physics, and its drawing.
// One job: how the plane moves, how it breaks, and what it looks like from behind.

'use strict';

// Feet and knots are what pilots read; metres and metres-per-second are what the
// simulation keeps. The two converters live here so no other file guesses.
function metresToFeet(m) { return m * 3.28084; }
function metresPerSecondToKnots(v) { return v * 1.94384; }
function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function lerp(a, b, t) { return a + (b - a) * t; }

// The course runs east, so runway 09 and a 090 heading agree. The pilot's
// heading is relative to the course; the display adds 90.
const COURSE_HEADING = 90;
function displayHeading(state) {
  return (((COURSE_HEADING + state.heading) % 360) + 360) % 360;
}

// A fresh plane at the start of a sortie. x/z are metres along the course,
// y is metres above the water, heading is degrees (0 = straight down the course).
function newPlaneState(course) {
  return {
    x: course.startX, y: course.startAlt, z: course.startZ,
    heading: 0, pitch: 0, bank: 0,
    speed: 34, throttle: 0.55, boost: 0,
    fuel: 1.0, hull: 100, lives: 3,
    score: 0, ringsPassed: 0, timeLeft: course.timeLimit,
    elapsed: 0, invulnerable: 0, landed: false, crashed: false,
    verticalSpeed: 0, groundSpeed: 34, gustPhase: 0,
  };
}

// One physics step. input is { pitchTarget, bankTarget, throttleTarget, boost }.
// Returns an event string ('ring', 'crash', 'landed', 'fuel-empty') or ''.
function stepFlight(state, input, course, dt) {
  state.elapsed += dt;
  state.timeLeft -= dt;
  state.invulnerable = Math.max(0, state.invulnerable - dt);
  state.gustPhase += dt;

  // Throttle eases toward the target; boost is a short burst on top of it.
  state.throttle = lerp(state.throttle, input.throttleTarget, Math.min(1, dt * 1.6));
  state.boost = Math.max(0, state.boost - dt);
  const boostThrust = state.boost > 0 ? 14 : 0;

  // Bank and pitch ease toward what the pilot asks for; the plane resists
  // instantly snapping, which is what makes it feel like a plane, not a cursor.
  state.bank = lerp(state.bank, input.bankTarget, Math.min(1, dt * 3.2));
  state.pitch = lerp(state.pitch, input.pitchTarget, Math.min(1, dt * 2.6));

  // Speed: throttle sets the cruise, diving adds speed, climbing bleeds it,
  // and a full tank of drag keeps the top end honest.
  const cruise = 26 + state.throttle * 46 + boostThrust;
  const pitchEffect = -Math.sin(state.pitch * Math.PI / 180) * 22;
  const targetSpeed = clamp(cruise + pitchEffect, 18, 96);
  state.speed = lerp(state.speed, targetSpeed, Math.min(1, dt * 0.9));

  // Turning: bank rolls the lift vector, so heading follows the bank —
  // a right bank turns the nose right, toward +x.
  const turnRate = state.bank * 0.55 * (state.speed / 60); // deg per second
  state.heading = clamp(state.heading + turnRate * dt, -38, 38);
  if (Math.abs(input.bankTarget) < 2) state.heading = lerp(state.heading, 0, Math.min(1, dt * 0.25));

  // A slow, seeded crosswind nudges the plane sideways; it is part of the
  // course, not randomness — the same seed always blows the same way.
  const gust = Math.sin(state.gustPhase * 0.7) * 1.6 + Math.sin(state.gustPhase * 1.9) * 0.7;

  // Move along the heading, climb and sink with the pitch.
  const hdgRad = state.heading * Math.PI / 180;
  const vx = Math.sin(hdgRad) * state.speed + gust * 0.35;
  const vz = Math.cos(hdgRad) * state.speed;
  state.x += vx * dt;
  state.z += vz * dt;
  state.verticalSpeed = Math.sin(state.pitch * Math.PI / 180) * state.speed;
  state.y += state.verticalSpeed * dt;
  state.groundSpeed = state.speed;
  state.y = clamp(state.y, 1.5, 420);

  // Fuel burns with throttle; an empty tank means a glide, not a fall.
  if (state.throttle > 0.05 && state.fuel > 0) {
    state.fuel = Math.max(0, state.fuel - dt * (0.0035 + state.throttle * 0.006));
    if (state.fuel === 0) return 'fuel-empty';
  }

  // Terrain: the ground under the plane decides a crash, never the sky.
  const ground = course.groundHeight(state.x, state.z);
  if (state.y < ground + 2.5 && state.invulnerable <= 0) {
    return crashPlane(state, course);
  }
  return '';
}

// A crash costs hull and a life, then puts the plane back at the last ring
// it cleared, high enough to recover. The third crash ends the sortie.
function crashPlane(state, course) {
  state.hull -= 34;
  state.lives -= 1;
  state.crashed = true;
  state.invulnerable = 3;
  if (state.lives <= 0 || state.hull <= 0) return 'gameover';
  const back = lastSafeSpot(course, state);
  state.x = back.x; state.y = back.y; state.z = back.z;
  state.heading = 0; state.pitch = 0; state.bank = 0;
  state.speed = 34; state.throttle = 0.55;
  return 'crash';
}

// Gentle landing check for the night sortie: on the strip, slow, sinking
// slowly, wings near level. Anything else on the ground is a crash.
function checkLanding(state, course) {
  if (!course.runway) return '';
  const rw = course.runway;
  const overStrip = Math.abs(state.x - rw.x) < rw.halfWidth + 6 &&
    state.z > rw.zStart && state.z < rw.zEnd;
  if (!overStrip) return '';
  if (state.y <= rw.elevation + 1.2) {
    const vs = Math.abs(state.verticalSpeed);
    const level = Math.abs(state.bank) < 9 && Math.abs(state.pitch) < 7;
    if (state.speed < 42 && vs < 4.5 && level) {
      state.landed = true;
      state.score += 500 + Math.round(state.timeLeft) * 5;
      return 'landed';
    }
    return crashPlane(state, course);
  }
  return '';
}

// The plane, drawn from behind and slightly above, in screen space.
// (cx, cy) is the fuselage centre; scale is pixels per metre at the plane;
// bankDeg rolls the whole drawing, pitchDeg nudges it up and down.
function drawPlane(ctx, cx, cy, scale, bankDeg, pitchDeg, night, t) {
  ctx.save();
  ctx.translate(cx, cy + pitchDeg * 0.35);
  ctx.rotate(bankDeg * Math.PI / 180 * 0.55);
  ctx.scale(scale, scale);

  // Propeller disc, blurred by speed: a translucent disc with two blades.
  const propR = 13;
  const propGrad = ctx.createRadialGradient(0, -2, 1, 0, -2, propR);
  propGrad.addColorStop(0, 'rgba(200,220,235,0.10)');
  propGrad.addColorStop(0.75, 'rgba(200,220,235,0.28)');
  propGrad.addColorStop(1, 'rgba(200,220,235,0.05)');
  ctx.fillStyle = propGrad;
  ctx.beginPath(); ctx.arc(0, -2, propR, 0, Math.PI * 2); ctx.fill();
  const bladeAngle = (t * 9) % Math.PI;
  ctx.strokeStyle = 'rgba(40,50,60,0.55)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(Math.cos(bladeAngle) * -propR, -2 + Math.sin(bladeAngle) * -propR);
  ctx.lineTo(Math.cos(bladeAngle) * propR, -2 + Math.sin(bladeAngle) * propR);
  ctx.stroke();

  // Floats: two long hulls under the plane, the reason it can land on water.
  ctx.fillStyle = '#274b63';
  roundRect(ctx, -17, 12, 9, 26, 4); ctx.fill();
  roundRect(ctx, 8, 12, 9, 26, 4); ctx.fill();
  ctx.fillStyle = '#f2f5f7';
  roundRect(ctx, -17, 12, 9, 7, 3); ctx.fill();
  roundRect(ctx, 8, 12, 9, 7, 3); ctx.fill();
  // Struts from floats to fuselage.
  ctx.strokeStyle = '#274b63'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-12, 12); ctx.lineTo(-8, 2); ctx.moveTo(12, 12); ctx.lineTo(8, 2);
  ctx.stroke();

  // Main wing: high, wide, amber on top with a white tip stripe.
  ctx.fillStyle = '#f5a623';
  roundRect(ctx, -52, -6, 104, 9, 4); ctx.fill();
  ctx.fillStyle = '#f2f5f7';
  roundRect(ctx, -52, -6, 12, 9, 4); ctx.fill();
  roundRect(ctx, 40, -6, 12, 9, 4); ctx.fill();
  ctx.fillStyle = '#d97b06';
  ctx.fillRect(-52, 1, 104, 2);

  // Fuselage: cream body, coral nose, teal tail stripe, dark windows.
  ctx.fillStyle = '#f7f3e8';
  roundRect(ctx, -9, -14, 18, 34, 8); ctx.fill();
  ctx.fillStyle = '#e4572e';
  roundRect(ctx, -9, -14, 18, 8, 6); ctx.fill();
  ctx.fillStyle = '#1f7a6d';
  ctx.fillRect(-9, 8, 18, 4);
  ctx.fillStyle = '#16283a';
  roundRect(ctx, -6, -8, 12, 7, 3); ctx.fill();
  ctx.fillStyle = 'rgba(160,210,235,0.85)';
  ctx.fillRect(-5, -7, 10, 3);
  // Registration on the rear fuselage, readable in the shot.
  ctx.fillStyle = '#16283a';
  ctx.font = 'bold 7px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GW-7', 0, 17);

  // Tailplane and fin.
  ctx.fillStyle = '#f5a623';
  roundRect(ctx, -20, 16, 40, 6, 3); ctx.fill();
  ctx.fillStyle = '#1f7a6d';
  ctx.beginPath();
  ctx.moveTo(-4, 14); ctx.lineTo(4, 14); ctx.lineTo(2, 2); ctx.lineTo(-2, 2);
  ctx.closePath(); ctx.fill();

  // Navigation lights: red left, green right, brighter at night.
  const glow = night ? 1 : 0.55;
  ctx.fillStyle = 'rgba(255,60,60,' + glow + ')';
  ctx.beginPath(); ctx.arc(-52, -2, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(60,255,140,' + glow + ')';
  ctx.beginPath(); ctx.arc(52, -2, 2.4, 0, Math.PI * 2); ctx.fill();

  ctx.restore();
}

// Small helper: a filled rounded rectangle, since Canvas has no native one
// on every target. Used by the plane and the HUD alike.
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
