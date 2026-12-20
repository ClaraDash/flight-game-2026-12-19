# flight-game-2026-12-19

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/ClaraDash/flight-game-2026-12-19/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/ClaraDash/flight-game-2026-12-19/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**You don't fly the plane. You fly the wind. — Wind Shepherd （驭风信使）.** The mail glider has no engine and no controls you can touch. Drag to paint gusts of wind into the sky — upward beneath the glider for lift, rightward behind it for a tailwind, downward above it to descend — and shepherd it through golden rings to the village, skimming the green low and slow to drop the letter. Painting spends your breath; gliding restores it. You watch from a **chase camera behind the glider** — valley, river and village ahead, the next golden ring big in frame, your painted wind glowing as ribbons and swirl streamlines wrapped around the aircraft (press **C** for the side view).

![Dawn Post in chase view: the mail glider large from behind, painted wind swirling around it, the last golden ring and the village ahead, slogan and ALTITUDE / AIRSPEED / HDG HUD in frame](screenshots/1-fly-the-wind.jpg)

## The one mechanism, and what it makes you decide

- **Chase camera, side view on C** — the default view sits behind and above the glider: recognisable valley terrain with river, fields and pine slopes, far ridges on the horizon, the aircraft in frame with pilot, scarf and mail satchel, target rings ahead shrinking with distance, the village beacon column, and altitude, speed and heading lit on the HUD. Press C (or the 🎥 button) for the classic side view; painting works the same in both — in chase view, drag up for lift beneath the glider, down for sink above it, right for a tailwind.
- **Paint the wind** — every gust is a stroke you draw, with direction, strength and a few seconds of life. Streamline motes ride the total wind field, so the air itself is visible: your painted ribbons, free thermals, cold sink, storm shoves.
- **Breath （气息）** — painting spends it, gliding restores it, running dry leaves you winded. Short strokes in a storm, long ribbons in a calm valley: the meter turns weather into decisions.
- **A real glider** — lift from forward airspeed, drag, stall when too slow, overspeed strain when too fast, angle-of-attack damping in dives and climbs. You cannot throttle out of trouble; you can only make better air.
- **The mail drop** — delivery is a low pass over the village green (below 90 m, under 130 km/h) or a gentle landing on it. Approach guidance, a beacon column and landing flags mark the drop; too high or too fast and the letter stays in the satchel.
- **Golden postmarks** — one perforated stamp hides off the racing line on every route, high over a thermal or past a stone gate. Thread it for +400 and a page in the logbook; mountain-wave lift downwind of the peaks is how you get up there.
- **Braided gusts** — painting fresh strokes over still-fresh strokes braids them into a stronger current. Keep painting the same ribbon and the air carries further than any single stroke.
- **The pre-flight briefing** — before every launch, a board reads the sky for you: forecast computed from the route's own weather data (thermal lanes, sink pools, stone gates, the storm band, today's headwind), a profile strip of the whole valley, and a sealed hint for where the postmark hangs — by what it hangs near, never by coordinates.

## What's inside

- **8 mail routes, 39 rings, 24 stars** — Dawn Post 晨光邮路 (tutorial valley), Thermal Fields 热气流原野 (free lift, circling birds), The Long Sink 长沉谷 (descending air), Canyon Run 峡谷穿行 (rings in the stone gates at dusk), Storm Front 风暴前线 (rain, lightning, turbulence), Night Mail 夜航信使 (moonlight, lit windows, glowing painted wind), Headwind Ridge 逆风山脊 (ridge lift), The Shepherd's Trial 驭风试炼 (everything, at ember dusk). Three stars per route: deliver, thread most rings, beat par time and breath.
- **Flight instruments, lit** — ALTITUDE / AIRSPEED / VERT SPEED readouts, a live compass strip with HDG, an altimeter / airspeed / variometer dial cluster, and a wind rose showing the total air at the wing — weather plus everything you painted — with glide ratio and energy height beneath it. Route progress strip with ring, postmark and village markers; stall, overspeed and approach warnings.
- **The shepherd's logbook** — every flight written down: career totals, per-route best scores and postmark ticks, and twelve achievements (First Letter, Storm Rider, Night Owl, Grand Shepherd…) that toast in as parchment slips when earned. Press L.
- **A living sky** — migrating bird flocks, a striped balloon on the thermal lanes, a rival mail glider working the next valley, ridge windmills, chimney smoke, a child's kite over the green, fireflies at dusk, aurora and shooting stars on the night route, a rainbow over the storm.
- **Full game shell** — title, route cards with stars and pars, help, pause, victory with score breakdown, forced-landing / crash / lost endings with advice, restart, mute. Mouse, touch and keyboard (arrows/WASD blow wind, C chase/side camera, P pause, R restart, L logbook, M mute, H help). WebAudio synth: wind rush that follows airspeed, ring chimes, postmark thump, achievement post-horn, distant birdsong, thunder, delivery fanfare.
- **Procedural world** — layered parallax ridges, pine forests, snow caps, launch tower with windsock, lit village houses and church tower, dawn/day/dusk/storm/night palettes. Offline, no network requests, no assets.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Any static file server pointed at `game/` works too; the game makes no network requests. Self-tests: `node tests/selftest.mjs` (glide trim, stall recovery, painted-gust climb, mail drop, and an autopilot that paints wind like a player and delivers on the opening routes) or open `?test=1` in the browser. Screenshot presets live at `?shot=1` … `?shot=4` (dawn chase cover, storm-front chase, night-mail chase, delivered).

## Layout

- `game/src/levels.js` — the 8 routes as data: terrain, thermals, sink, storms, rings, palettes
- `game/src/physics.js` — pure glider physics: lift/drag/stall, painted-gust wind field, mail drop, scoring
- `game/src/render.js` — procedural canvas painting (side view): sky, ridges, terrain, village, wind ribbons, the glider
- `game/src/chase.js` — chase camera: pseudo-3D valley projection, rings ahead by distance, painted-wind swirl, the glider from behind
- `game/src/sky.js` — the living sky: flocks, balloon, rival glider, windmills, kite, aurora, postmark stamps
- `game/src/logbook.js` — career log, twelve achievements, logbook screen and achievement toasts
- `game/src/briefing.js` — pre-flight briefing board: forecast, route profile strip, postmark hints
- `game/src/app.js` — state, paint-the-wind input, HUD instruments, title/routes/help/pause/end screens
- `game/src/sound.js`, `game/src/rng.js`, `game/src/selftest.js` — synth audio, seeded RNG, shared self-tests
- `main.ts` / `vendor/makefun-game.ts` — make.fun dossier hand-in (kit starter plus a Wind Shepherd preflight)

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
