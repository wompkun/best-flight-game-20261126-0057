# Merapi Dawn Run — 7 Legs, 24 Rings, 5 Airfields, 12 Passengers, 4 Refits, 20 Feats

![make.fun badge](https://make.fun/badge/best-flight-game-20261126-0057.svg)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/wompkun/best-flight-game-20261126-0057/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/wompkun/best-flight-game-20261126-0057/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

A dawn mail-run flight game over recognisable Java: fly a little red-and-cream
prop plane (PK-MDR) from Yogyakarta to Solo, Semarang, Malang and Banyuwangi,
threading 24 target rings through the Merapi valley, over terraced rice fields,
coastline and towns — then land it, on the runway, in front of Inspector Ratna.

Referral: `jk303ka9`

## The game

- **7 legs, 24 rings, 5 airfields** — Adisutjipto (Yogyakarta), Adi Sumarmo
  (Solo), Ahmad Yani (Semarang), Abdulrachman Saleh (Malang), Blimbingsari
  (Banyuwangi). Each leg has its own weather: dawn fog, valley crosswind,
  afternoon rain, a thunderstorm, and a clear dawn for the finale.
- **12 named passengers** with stories — Mbok Sari the jamu seller, Agus the
  volcano researcher, Sinta the coffee farmer — and one hidden critic:
  Inspector Ratna rides the final leg. Land badly in front of her and your
  licence is on the line.
- **Real flying decisions** — throttle and turn discipline, stall below
  28 m/s (22 m/s with flaps), bank to turn, fuel that burns, wind that
  pushes you off the line. Grass landings are crashes; smooth landings score.
- **Progression** — earn coins per leg and spend them in the hangar on
  4 refits (turbo engine, long wings, extra tank, precision instruments),
  chase 20 feats, and keep flying in Endless mode after the campaign.
- **Procedural sound** — WebAudio engine hum, wind, ring chimes, landing
  thuds. No audio files, no network requests, no libraries: plain static
  files under `game/`, vanilla JS ES modules and Canvas 2D.

## Controls

| Key | Action |
| --- | --- |
| W / S or ↑ / ↓ | Pitch up / down |
| A / D or ← / → | Bank left / right |
| Shift / Ctrl | Throttle up / down (or hold) |
| F | Flaps |
| Mouse drag | Look around (camera) |
| 1 / 2 / 3 | Chase / cockpit / wing camera |
| M | Mute · Space: pause · R: restart leg · Enter: confirm |

## Play it

Open `game/index.html` in a desktop browser (or serve `game/` with any
static server). No build step, no network.

## Structure

```
game/
  index.html        page + canvas
  src/
    config.js       tuning constants (speeds, stall, fuel, ring size)
    random.js       seeded PRNG + value noise (deterministic world)
    world.js        heightmap, airfields, 7 legs, 24 rings, passengers
    physics.js      throttle/drag/lift/stall/bank/wind/fuel/landing
    state.js        scoring, campaign state, shop, feats
    input.js        keyboard + mouse
    audio.js        procedural WebAudio (engine, wind, chimes)
    render.js       pseudo-3D terrain, plane, rings, runways, HUD
    shots.js        deterministic screenshot scenes + autopilot
    main.js         boot, game loop, leg flow
```

Tests: `node --test tests/*.test.mjs` (physics, world determinism, scoring).

## License

MIT — see [LICENSE](LICENSE).
