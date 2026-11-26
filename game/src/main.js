// Game boot + loop + leg flow. Wires input, physics, audio and render
// together; the rules live in physics.js/state.js, the pictures in render.js.
import { CONFIG } from './config.js';
import { createWorld, LEGS, AIRFIELDS, UPGRADES, terrainHeight, fieldAt } from './world.js';
import { createPlane, stepPlane, angleDiff, checkRing } from './physics.js';
import { createGameState, SCREENS, scoreRing, scoreLanding, finishLeg, buyUpgrade, legBriefing, awardFeat } from './state.js';
import { createInput, bindInput, pollInput, takePressed } from './input.js';
import { createAudio, ensureAudio, updateAudio, playRing, playThud, playClick, playCrash, setMuted } from './audio.js';
import { render } from './render.js';
import { stageShot } from './shots.js';
import { mulberry32 } from './random.js';

export function createGame(canvas) {
  const world = createWorld(CONFIG.seed);
  const rng = mulberry32(CONFIG.seed + 5);
  const clouds = [];
  for (let i = 0; i < 14; i++) {
    clouds.push({
      x: (rng() - 0.5) * 11000,
      z: (rng() - 0.5) * 11000,
      alt: 900 + rng() * 900,
    });
  }
  const game = {
    w: 1280, h: 720,
    canvas,
    world,
    clouds,
    plane: createPlane(AIRFIELDS[0]),
    state: createGameState(),
    input: createInput(),
    audio: createAudio(),
    cameraMode: 1,
    now: 0,
    leg: LEGS[0],
    rings: LEGS[0].rings.map((r) => ({ ...r, passed: false })),
    nextRingIndex: 0,
    nextRing: LEGS[0].rings[0],
    upgrades: UPGRADES,
    briefing: null,
    endlessRings: [],
  };
  game.plane.throttle = 0;
  try {
    const best = Number(globalThis.localStorage?.getItem('merapi-dawn-run-best') ?? 0);
    if (Number.isFinite(best)) game.state.best = best;
  } catch { /* storage unavailable: best stays 0 */ }
  return game;
}

function windFor(game) {
  const w = game.leg?.weather;
  if (!w) return { speed: 0, dirX: 0, dirZ: 0 };
  const rad = ((w.windDir ?? 0) * Math.PI) / 180;
  return { speed: w.wind, dirX: Math.sin(rad), dirZ: -Math.cos(rad) };
}

function say(game, text, seconds = 3) {
  game.state.message = text;
  game.state.messageUntil = game.now + seconds;
}

function startLeg(game, index) {
  const leg = LEGS[index];
  game.state.legIndex = index;
  game.state.ringIndex = 0;
  game.state.legScore = 0;
  game.state.screen = SCREENS.BRIEFING;
  game.leg = leg;
  game.rings = leg.rings.map((r) => ({ ...r, passed: false }));
  game.nextRingIndex = 0;
  game.nextRing = game.rings[0];
  game.briefing = legBriefing(game.state);
  game.plane = createPlane(leg.from);
  game.plane.upgrades = Object.fromEntries(game.state.upgradesOwned.map((id) => [id, true]));
  game.plane.fuel = CONFIG.fuelCapacity + (game.plane.upgrades.tank ? 40 : 0);
  game.plane.throttle = 0;
  game.state.legStartTime = game.now;
}

function startEndless(game) {
  game.state.mode = 'endless';
  game.state.screen = SCREENS.PLAY;
  game.state.score = 0;
  game.state.ringsPassed = 0;
  game.leg = null;
  game.plane = createPlane(AIRFIELDS[0]);
  game.plane.fuel = 100;
  game.endlessRings = [];
  spawnEndlessRing(game);
  game.nextRing = game.endlessRings[0];
  game.nextRingIndex = 0;
  say(game, 'MODE ENDLESS — lewati ring demi ring, jangan kehabisan bahan bakar!', 4);
}

function spawnEndlessRing(game) {
  const p = game.plane;
  const ahead = 900 + Math.random() * 600;
  const side = (Math.random() - 0.5) * 1000;
  const fx = Math.sin(p.heading); const fz = -Math.cos(p.heading);
  const rx = Math.cos(p.heading); const rz = Math.sin(p.heading);
  const x = p.x + fx * ahead + rx * side;
  const z = p.z + fz * ahead + rz * side;
  const ground = terrainHeight(game.world, x, z);
  game.endlessRings.push({
    x, z,
    alt: Math.max(ground + 120, 200 + Math.random() * 250),
    radius: CONFIG.ringRadius,
    dirX: fx, dirZ: fz,
    passed: false,
  });
}

function landPlane(game) {
  const p = game.plane;
  const field = fieldAt(game.world, p.x, p.z) ?? game.leg?.to;
  const alignDeg = Math.abs(angleDiff(p.heading, ((field?.runwayHeading ?? 0) * Math.PI) / 180)) * 180 / Math.PI;
  const onRunway = !!fieldAt(game.world, p.x, p.z);
  const touchdownOffset = field ? Math.abs(p.x - field.x) + Math.abs(p.z - field.z) : 9999;
  const landingScore = scoreLanding({ onRunway, alignDeg, speed: p.speed, touchdownOffset, gearDown: true });
  const seconds = game.now - game.state.legStartTime;
  const result = finishLeg(game.state, landingScore, p.fuel, seconds);
  game.state.lastLeg = result;
  game.state.screen = SCREENS.OVER;
  playThud(game.audio);
  if (landingScore >= 90) say(game, 'Pendaratan sutra!', 3);
  if (game.state.legIndex === 6) {
    game.state.feats.add('leg-7');
    game.state.feats.add('campaign');
    if (game.state.score > 6000) game.state.feats.add('ace');
    game.state.screen = SCREENS.COMPLETE;
  }
  saveBest(game);
}

function saveBest(game) {
  if (game.state.score > game.state.best) {
    game.state.best = game.state.score;
    try { globalThis.localStorage?.setItem('merapi-dawn-run-best', String(game.state.best)); } catch { /* ignore */ }
  }
}

function crashPlane(game) {
  game.plane.crashed = true;
  game.state.screen = SCREENS.OVER;
  playCrash(game.audio);
  saveBest(game);
}

function checkFeats(game) {
  const p = game.plane;
  const ground = terrainHeight(game.world, p.x, p.z);
  if (p.alt - ground < 120 && p.speed > 30) {
    game.state.lowFlyTime += 1 / 60;
    if (game.state.lowFlyTime > 10) awardFeat(game.state, 'low-flyer');
  } else {
    game.state.lowFlyTime = 0;
  }
  const dm = Math.hypot(p.x - game.world.merapi.x, p.z - game.world.merapi.z);
  if (dm < 1500 && p.alt > 2900) awardFeat(game.state, 'volcano');
}

function stepPlay(game, dt) {
  const input = pollInput(game.input);
  const plane = game.plane;
  const wind = windFor(game);
  stepPlane(plane, {
    pitch: input.pitch, roll: input.roll,
    throttle: input.throttle, flaps: input.flaps, wind,
  }, game.world, dt);
  updateAudio(game.audio, plane);
  checkFeats(game);

  // Rings.
  const rings = game.state.mode === 'endless' ? game.endlessRings : game.rings;
  const next = rings[game.nextRingIndex];
  if (next && !next.passed) {
    const offset = checkRing(plane, next);
    if (offset !== null && offset <= next.radius) {
      next.passed = true;
      let s = scoreRing(offset, next.radius);
      if (plane.upgrades.instruments) s = Math.round(s * 1.1);
      game.state.legScore += s;
      game.state.ringsPassed += 1;
      game.state.totalRings += 1;
      if (offset < 3) awardFeat(game.state, 'perfect-ring');
      if (game.state.ringsPassed === 1) awardFeat(game.state, 'first-ring');
      if (game.state.ringsPassed >= 20) awardFeat(game.state, 'collector');
      playRing(game.audio);
      say(game, `RING! +${s} poin`, 2);
      if (game.state.mode === 'endless') {
        plane.fuel = Math.min(140, plane.fuel + 6);
        game.nextRingIndex += 1;
        spawnEndlessRing(game);
        game.nextRing = game.endlessRings[game.nextRingIndex];
        if (game.state.ringsPassed >= 10) awardFeat(game.state, 'endless-10');
        if (game.state.ringsPassed >= 25) awardFeat(game.state, 'endless-25');
      } else {
        game.nextRingIndex += 1;
        game.nextRing = game.rings[game.nextRingIndex] ?? null;
        if (!game.nextRing) say(game, `Semua ring dilewati — mendarat di ${game.leg.to.city}!`, 4);
      }
    }
  }

  if (plane.crashed) { crashPlane(game); return; }
  if (plane.landed) {
    if (game.state.mode === 'endless') {
      // Touch-and-go in endless: refuel and take off again.
      plane.landed = false;
      plane.fuel = 100;
      plane.speed = 25;
      say(game, 'Touch-and-go! Bahan bakar penuh lagi.', 3);
    } else {
      landPlane(game);
    }
  }
  if (plane.fuel <= 0 && plane.alt < terrainHeight(game.world, plane.x, plane.z) + 60) {
    say(game, 'Bahan bakar habis!', 2);
  }
}

function handleKeys(game) {
  const input = game.input;
  const state = game.state;
  if (takePressed(input, 'mute')) setMuted(game.audio, !game.audio.muted);
  if (takePressed(input, 'cam1')) game.cameraMode = 1;
  if (takePressed(input, 'cam2')) game.cameraMode = 2;
  if (takePressed(input, 'cam3')) game.cameraMode = 3;
  if (takePressed(input, 'restart') && (state.screen === SCREENS.OVER || state.screen === SCREENS.PLAY)) {
    startLeg(game, state.legIndex);
    return;
  }
  if (state.screen === SCREENS.TITLE) {
    if (takePressed(input, 'confirm')) { playClick(game.audio); startLeg(game, 0); }
    else if (input.pressed.has('KeyE')) { input.pressed.delete('KeyE'); startEndless(game); }
  } else if (state.screen === SCREENS.BRIEFING) {
    if (takePressed(input, 'confirm')) { playClick(game.audio); state.screen = SCREENS.PLAY; say(game, `Leg ${state.legIndex + 1} — ${game.leg.name}: lepas landas!`, 3); }
  } else if (state.screen === SCREENS.SHOP) {
    for (let i = 0; i < 4; i++) {
      if (takePressed(input, `Digit${i + 1}`)) {
        const up = UPGRADES[i];
        if (buyUpgrade(state, up.id)) { playClick(game.audio); say(game, `${up.name} dipasang!`, 2); }
      }
    }
    if (takePressed(input, 'confirm')) { playClick(game.audio); startLeg(game, state.legIndex + 1); }
  } else if (state.screen === SCREENS.OVER) {
    if (takePressed(input, 'confirm')) {
      playClick(game.audio);
      if (game.plane.crashed) { state.screen = SCREENS.TITLE; game.plane = createPlane(AIRFIELDS[0]); }
      else if (state.legIndex < 6) { state.screen = SCREENS.SHOP; }
      else { state.screen = SCREENS.TITLE; }
    }
  } else if (state.screen === SCREENS.COMPLETE) {
    if (takePressed(input, 'confirm')) { state.screen = SCREENS.TITLE; state.score = 0; state.money = 0; state.upgradesOwned = []; }
    else if (input.pressed.has('KeyE')) { input.pressed.delete('KeyE'); startEndless(game); }
  }
  if (takePressed(input, 'pause') && state.screen === SCREENS.PLAY) {
    state.screen = SCREENS.TITLE;
  }
}

export function boot(canvas) {
  const game = createGame(canvas);
  const ctx = canvas.getContext('2d');
  const resize = () => {
    game.w = canvas.clientWidth || 1280;
    game.h = canvas.clientHeight || 720;
    canvas.width = game.w;
    canvas.height = game.h;
  };
  resize();
  globalThis.addEventListener('resize', resize);
  bindInput(globalThis.window, game.input);
  globalThis.window.addEventListener('keydown', () => ensureAudio(game.audio), { once: true });
  globalThis.window.addEventListener('pointerdown', () => ensureAudio(game.audio), { once: true });

  // Screenshot hook: ?shot=start|play|approach|end stages a deterministic scene.
  const params = new URLSearchParams(globalThis.location?.search ?? '');
  const shot = params.get('shot');
  if (shot) {
    stageShot(game, shot);
    render(ctx, game);
    return game;
  }

  let last = performance.now();
  let acc = 0;
  const STEP = 1 / 60;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    game.now += dt;
    handleKeys(game);
    if (game.state.screen === SCREENS.PLAY) {
      acc += dt;
      while (acc >= STEP) { stepPlay(game, STEP); acc -= STEP; }
    }
    render(ctx, game);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return game;
}

if (typeof globalThis.document !== 'undefined') {
  const canvas = globalThis.document.getElementById('game');
  if (canvas) boot(canvas);
}
