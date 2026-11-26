// audio.js — every sound in the game, synthesised live with WebAudio:
// the engine hum, the wind, the ring chime, the crash and the landing.
// One job: sound with no audio files, no network, nothing to download.

'use strict';

// The sound board. Created lazily on the first user gesture, because
// browsers refuse audio before one; in a screenshot run it stays silent.
function newSoundBoard() {
  return { ctx: null, engine: null, engineGain: null, wind: null, windGain: null, muted: false };
}

function ensureAudio(board) {
  if (board.ctx) return true;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    board.ctx = new AC();
    // Engine: a sawtooth through a low-pass, its pitch following the throttle.
    board.engine = board.ctx.createOscillator();
    board.engine.type = 'sawtooth';
    board.engine.frequency.value = 62;
    const filter = board.ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 320;
    board.engineGain = board.ctx.createGain();
    board.engineGain.gain.value = 0;
    board.engine.connect(filter); filter.connect(board.engineGain);
    board.engineGain.connect(board.ctx.destination);
    board.engine.start();
    // Wind: a looping noise buffer through a band-pass, louder with speed.
    const len = board.ctx.sampleRate * 2;
    const buf = board.ctx.createBuffer(1, len, board.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    board.wind = board.ctx.createBufferSource();
    board.wind.buffer = buf; board.wind.loop = true;
    const band = board.ctx.createBiquadFilter();
    band.type = 'bandpass'; band.frequency.value = 900; band.Q.value = 0.6;
    board.windGain = board.ctx.createGain();
    board.windGain.gain.value = 0;
    board.wind.connect(band); band.connect(board.windGain);
    board.windGain.connect(board.ctx.destination);
    board.wind.start();
    return true;
  } catch (e) {
    return false;
  }
}

// Called every frame while flying: the engine and the wind follow the plane.
function updateEngineSound(board, throttle, speed, flying) {
  if (!board.ctx || board.muted) return;
  const t = board.ctx.currentTime;
  const on = flying ? 1 : 0;
  board.engine.frequency.setTargetAtTime(52 + throttle * 66 + speed * 0.35, t, 0.12);
  board.engineGain.gain.setTargetAtTime(on * (0.028 + throttle * 0.05), t, 0.15);
  board.windGain.gain.setTargetAtTime(on * Math.min(0.06, speed * 0.0009), t, 0.2);
}

// A short tone: one oscillator, one envelope, done. The chime is three.
function blip(board, freq, dur, type, vol, when) {
  if (!board.ctx || board.muted) return;
  try {
    const t0 = board.ctx.currentTime + (when || 0);
    const o = board.ctx.createOscillator();
    const g = board.ctx.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol || 0.12, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(board.ctx.destination);
    o.start(t0); o.stop(t0 + dur + 0.05);
  } catch (e) { /* sound is decoration; a failure never stops the game */ }
}

function ringChime(board) {
  blip(board, 880, 0.22, 'sine', 0.14, 0);
  blip(board, 1318, 0.3, 'sine', 0.12, 0.07);
  blip(board, 1760, 0.4, 'sine', 0.1, 0.14);
}

function crashThud(board) {
  blip(board, 70, 0.5, 'triangle', 0.22, 0);
  blip(board, 48, 0.7, 'sine', 0.2, 0.05);
}

function landingJingle(board) {
  [523, 659, 784, 1046].forEach((f, i) => blip(board, f, 0.35, 'sine', 0.12, i * 0.11));
}

function toggleMute(board) {
  board.muted = !board.muted;
  if (board.ctx) {
    board.engineGain.gain.value = 0;
    board.windGain.gain.value = 0;
  }
  return board.muted;
}
