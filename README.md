# Gullwing Courier

[![make.fun](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/poppychan-cloud/best-flight-game-20261126-0057/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/poppychan-cloud/best-flight-game-20261126-0057/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)

An original flight game for the [make.fun best-flight-game-20261126-0057 bounty](https://make.fun/bounty/best-flight-game-20261126-0057): a dawn mail run over the Ember Isles in the Gullwing-7 floatplane. Chase view over recognisable terrain, live instruments, gold rings ahead, and altitude, speed and heading on the HUD.

## Play

Serve `game/` and open it in desktop Chrome:

```sh
node serve.ts
# then open http://localhost:8080
```

No build step, no network, no libraries — pure hand-written JavaScript and Canvas 2D. All art is drawn in code; all sound is synthesised live with WebAudio.

## Controls

- Arrow keys: pitch and bank (turn)
- Mouse: steer by pointer position; hold left button to boost
- W / S or Shift / Ctrl: throttle up / down
- B: boost · P: pause · M: sound · R: restart · 1/2/3: choose sortie

## The three sorties

1. **Ring Run** — Ember Bay: 8 gold rings over the water.
2. **Canyon Delivery** — Cinder Canyon: 8 rings through the canyon, one low pass through the ridge, then land on the strip.
3. **Night Landing** — Lantern Field: follow the rings down the glideslope and touch down on runway 09.

Thread a ring to score and gain time. Fuel burns with throttle; the mountains cost hull. Land gentle on the strip to deliver the mail.

## Screenshots

`shots.json` lists the four deterministic shots (`?shot=cover|title|canyon|landing` with a fixed seed): the cover is the ring run with the full HUD and instrument strip, then the title screen, the canyon at golden hour, and the night landing.

## Layout

- `game/index.html` — the page and the script load order
- `game/src/flight.js` — the plane: state, physics, crash and landing, drawing
- `game/src/terrain.js` — seeded ground, sky, ridges, fields, water, clouds
- `game/src/rings.js` — the courses, ring passing, the runway and its lights
- `game/src/hud.js` — HUD panels, compass tape, instrument strip, title and debrief
- `game/src/input.js` — keyboard and mouse controls
- `game/src/audio.js` — synthesised engine, wind, chimes and jingles
- `game/src/shots.js` — deterministic `?shot=` scenes for the screenshots
- `game/src/main.js` — boot, state machine, frame loop, render pass
- `main.ts` — hands the game in (copies `game/` and `screenshots/`, writes `dossier.json`)
- `serve.ts` — local static server for play-testing
