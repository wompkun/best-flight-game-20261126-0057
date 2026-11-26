# Merapi Dawn Run — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build "Merapi Dawn Run" — a complete pseudo-3D chase-view flight game (7 legs, 24 rings, 5 airfields, 12 named passengers, 4 refits, inspector finale, endless mode) as a make.fun entry in `best-flight-game-20261126-0057-build/`.

**Architecture:** Vanilla JS ES modules, no libraries. Canvas 2D pseudo-3D terrain renderer (projected heightmap quads), pure-JS physics/scoring modules testable in Node, WebAudio procedural sound, deterministic `?shot=` scenes for 4 screenshots via Playwright headless Chromium.

**Tech Stack:** Node 24, vanilla JS (ES modules), Canvas 2D, WebAudio, playwright-core 1.49.1 (cached chromium-1148).

**Spec:** `~/workspace/makefun-sponsor/best-flight-game-20261126-0057-prompt.txt` + `~/workspace/makefun-sponsor/top-rank-analysis/best-site.md`

## Global Constraints

- Build dir: `~/workspace/makefun-sponsor/best-flight-game-20261126-0057-build/`; kit: `~/workspace/makefun-sponsor/best-flight-game-20261126-0057-kit/`.
- Write ALL game code in this session with write/edit tools; do NOT copy game code from starter/tool output/web. Exceptions: `vendor/makefun-game.ts` and `LICENSE` are kit copies verbatim.
- `main.ts` (Node 22, stdlib only) copies game/ + screenshots/ to `$MAKEFUN_OUTPUT_DIR` and writes dossier.json via `buildDossier` from vendor/makefun-game.ts.
- game/ static only, no network: every reference local or data: URI; index.html ≤1 MiB; game/ ≤993 entries & 48 MiB.
- screenshots/: 4 JPEGs, first = cover, each ≤256 KiB, long side ≤1280, short side ≥480, real renders of this game's code.
- README.md: LIVE make.fun badges only (`https://make.fun/badge/best-flight-game-20261126-0057.svg`, rank/reward badge `/wompkun/best-flight-game-20261126-0057/`), mention referral jk303ka9. LICENSE MIT + SPDX.
- `.makefun/owner.json` = `{"wallet":"9hQmUsW8qWRCqAdY3tgfVreF9Nd3s3CeghiAVcwh8uB8"}`.
- Title must advertise countable depth: 7 legs, 24 rings, 5 airfields, 12 passengers, 4 refits, 20 feats.
- No repo, no push, no submit, no wallet/keypair use. Parent does that.
- Target done ~17:00 WIB 26 Nov 2026; blind round-1 cutoff 19:57 WIB today.

## Review Focus

- Stall/landing edge: plane below stall speed with flaps vs without must behave differently; landing on grass (not runway) must crash, not silently pass.
- Ring pass when plane crosses the ring plane between two steps (tunnelling at high speed) must still register.
- Deterministic shots: same seed must give the same frame every run (no Math.random/Date in world/shots path).
- Screenshot legibility at contact-sheet size: HUD numbers, ring, runway and terrain must read when shrunk.
- No `http:` reference anywhere in game/ (gate fails the entry).

---

### Task 1: Tests first — physics + scoring + world determinism

**Files:**
- Create: `tests/physics.test.mjs`, `tests/world.test.mjs`, `tests/scoring.test.mjs`
- Test: `node --test tests/`

**Interfaces:**
- Consumes: nothing yet (tests define the API)
- Produces: `createPlane()`, `stepPlane(state, input, world, dt)` in `game/src/physics.js`; `createWorld(seed)`, `terrainHeight(world,x,z)`, `ringPassed(plane, ring)` in `game/src/world.js`; `scoreRing(dist)`, `scoreLanding(touchdown)` in `game/src/state.js`

- [ ] **Step 1: Write the failing tests**
  - physics: stall below 28 m/s loses altitude; flaps lower stall speed to ~22 m/s; bank 30° turns heading; throttle 0 bleeds speed; fuel burn > 0 at full throttle and 0 at throttle 0.
  - world: `terrainHeight` same value twice for same (x,z); Merapi peak > 1500 m; sea level where height < 0 near map edge; 5 airfields exist with runway heading; 24 rings total across 7 legs.
  - scoring: ring centre pass = 100, edge = ~25, miss = 0; landing aligned+slow+on-runway > 80, grass landing = crash (score 0 + crashed flag).
- [ ] **Step 2: Run tests to verify they fail** — Run: `node --test tests/` — Expected: FAIL (modules missing).
- [ ] **Step 3: Implement minimal modules to pass** — `game/src/physics.js`, `game/src/world.js`, scoring part of `game/src/state.js`.
- [ ] **Step 4: Run tests** — Expected: PASS, 0 failures.
- [ ] **Step 5: Commit** — (no git repo; skip, note in report).

### Task 2: World — heightmap, airfields, legs, passengers, weather

**Files:**
- Create: `game/src/random.js`, `game/src/config.js`, `game/src/world.js`

**Interfaces:**
- Consumes: `mulberry32(seed)` from random.js
- Produces: `WORLD` (seed 20261126): `terrainHeight(x,z)`, `terrainColor(x,z,h)` (sea/beach/terraces/forest/volcano/town), `AIRFIELDS[5]`, `LEGS[7]` (each: from, to, rings[3-4], weather, passengers[1-2], briefing), `PASSENGERS[12]`, `UPGRADES[4]`, `FEATS[20]`

- [ ] **Step 1: Write config.js** — constants: speeds, stall, fuel, ring radius, world size 12000 m, seed.
- [ ] **Step 2: Write random.js** — mulberry32 + value-noise 2D.
- [ ] **Step 3: Write world.js** — heightmap (island bumps + Merapi cone + noise), airfields with runways, 7 legs with 24 rings placed along great routes at varied altitudes, weather per leg (fog/crosswind/rain), passengers with stories, Inspector Ratna on leg 7.
- [ ] **Step 4: Run tests** — `node --test tests/` PASS.

### Task 3: Physics + state + input + audio

**Files:**
- Create: `game/src/physics.js`, `game/src/state.js`, `game/src/input.js`, `game/src/audio.js`

**Interfaces:**
- Consumes: world.js, config.js
- Produces: `stepPlane`, `checkRing`, `checkLanding`, `GameState` (screens: title/briefing/play/shop/over/complete/endless), `bindInput(canvas)`, `AudioEngine` (engine hum, wind, chime, thud — WebAudio only, lazy init on gesture)

- [ ] **Step 1: physics.js** — implement to pass Task 1 tests (throttle/drag/lift/stall/bank/pitch/wind/fuel, ground & runway collision, ring crossing with segment test).
- [ ] **Step 2: state.js** — screens, leg flow, score, fuel/damage, feats, upgrades shop logic (pure functions), endless mode generator.
- [ ] **Step 3: input.js** — keyboard (W/S pitch, A/D roll, Shift/Ctrl throttle, F flaps, Space pause, Enter start, M mute, 1/2/3 camera, R restart) + mouse drag camera / click.
- [ ] **Step 4: audio.js** — procedural WebAudio, no files.
- [ ] **Step 5: Run tests** — `node --test tests/` PASS.

### Task 4: Renderer — terrain, plane, rings, runway, HUD, screens

**Files:**
- Create: `game/src/render.js`, `game/index.html`, `game/src/main.js`

**Interfaces:**
- Consumes: world.js, physics.js, state.js, input.js, audio.js
- Produces: `render(ctx, game, w, h)` — sky/sun/clouds, projected terrain quads, rings, runway, plane sprite (banked), HUD (alt/speed/heading/fuel/leg/ring/next), screens; `main.js` boot + rAF loop + `?shot=` + `?seed=` hooks

- [ ] **Step 1: render.js terrain** — project 48×40 sample grid ahead of plane, fill quads by terrain color, horizon + dawn sky gradient + sun + clouds.
- [ ] **Step 2: render.js plane + rings + runway** — vector plane sprite with bank, ring torus as projected ellipse, runway strip + markings.
- [ ] **Step 3: render.js HUD + screens** — altimeter/speed tapes, compass strip, fuel gauge, artificial horizon, leg/ring banner, title/briefing/shop/over/complete screens with named passengers and numbers.
- [ ] **Step 4: index.html + main.js** — canvas fullscreen, module script, loop with fixed dt, shot hooks.
- [ ] **Step 5: Play-test headless** — load page, no console errors, canvas non-blank (pixel check).

### Task 5: Screenshot scenes (shots.js) + capture script

**Files:**
- Create: `game/src/shots.js`, `tools/shots.mjs`, `shots.json`
- Produces: `screenshots/1-start.jpg` (on runway, instruments lit), `2-play.jpg` (through ring over terraces), `3-approach.jpg` (runway ahead, full HUD), `4-end.jpg` (leg-complete score screen)

**Interfaces:**
- Consumes: world.js, physics.js, state.js, render.js
- Produces: `stageShot(name, world)` — deterministic autopilot steering fixed-step sim; capture script serves game/ via node http, screenshots 1280×720 with playwright-core (executablePath `~/.cache/ms-playwright/chromium-1148/chrome-linux/chrome`), JPEG quality ~80, asserts each ≤256 KiB

- [ ] **Step 1: shots.js** — autopilot: hold runway heading, climb to ring altitude, steer to next ring centre, descend to runway for approach; end scene plays a leg to completion via autopilot.
- [ ] **Step 2: tools/shots.mjs** — serve + capture 4 shots, verify sizes/dimensions.
- [ ] **Step 3: View each screenshot** — read the image files, confirm plane + instruments + ring/runway + terrain visible.
- [ ] **Step 4: Fix legibility issues found, re-capture.**

### Task 6: main.ts + README + owner.json + local verification

**Files:**
- Create: `main.ts`, `README.md`, `.makefun/owner.json`
- Copy (kit, verbatim): `vendor/makefun-game.ts`, `LICENSE` (already copied)

**Interfaces:**
- Consumes: game/, screenshots/
- Produces: `out/dossier.json` via buildDossier; verification: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` exits 0, dossier written, no http: refs in game/

- [ ] **Step 1: main.ts** — write fresh (stdlib only), copy game/ + screenshots/, write dossier.json with caps from kit starter.
- [ ] **Step 2: README.md** — title with numbers, live make.fun badges, referral jk303ka9, how to play, controls.
- [ ] **Step 3: .makefun/owner.json** — wallet as specified.
- [ ] **Step 4: Run verification** — `MAKEFUN_OUTPUT_DIR=out node main.ts`; check dossier.json exists; grep game/ for `http:`/`https:` (must be none); check screenshot sizes; run `node --test tests/` once more.
- [ ] **Step 5: Report** — file list + line counts, concept + title numbers, verification results, screenshot paths, gaps.
