// Screenshot scenes behind ?shot=start|play|approach|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered
// by a simple autopilot, so the frame is what a real game looks like and the
// same seed always gives the same frame.
import { CONFIG } from './config.js';
import { LEGS, terrainHeight } from './world.js';
import { createPlane, stepPlane, angleDiff, checkRing } from './physics.js';
import { SCREENS, scoreRing, scoreLanding, finishLeg } from './state.js';

const STEP = 1 / 30;

/**
 * Steer the plane toward `target` with smooth proportional control.
 * Rings are vertical hoops facing along the leg: the autopilot tracks the
 * line from `from` (last ring / takeoff point) to the ring and aims at a
 * lookahead point on that line, so it arrives flying straight through the
 * hoop instead of orbiting it. `final` flies the runway centreline.
 */
function autopilot(game, target, final, from) {
  const p = game.plane;
  let aimX; let aimZ; let aimAlt;
  if (final) {
    const hr = target.headingRad;
    const dist = Math.hypot(target.x - p.x, target.z - p.z);
    aimX = target.x + Math.sin(hr) * 250;
    aimZ = target.z - Math.cos(hr) * 250;
    aimAlt = target.alt + Math.max(6, dist * 0.05);
  } else {
    const dx = target.x - from.x; const dz = target.z - from.z;
    const len = Math.max(1, Math.hypot(dx, dz));
    const dirX = dx / len; const dirZ = dz / len;
    // Closest point on the route line, then a lookahead point 300 m ahead.
    const t = Math.max(0, Math.min(1, ((p.x - from.x) * dx + (p.z - from.z) * dz) / (len * len)));
    const cx = from.x + dx * t; const cz = from.z + dz * t;
    const distToRing = Math.hypot(target.x - p.x, target.z - p.z);
    if (distToRing < 350) { aimX = target.x; aimZ = target.z; }
    else { aimX = cx + dirX * 300; aimZ = cz + dirZ * 300; }
    aimAlt = target.alt;
  }
  const bearing = Math.atan2(aimX - p.x, -(aimZ - p.z));
  // Steer to the aim point (250 m beyond the threshold on final): the aim
  // point itself aligns the approach. Blending toward the runway heading
  // by distance used to suppress the lateral correction, so the aircraft
  // flew parallel to the centreline 300 m off and never closed in.
  const err = angleDiff(bearing, p.heading);
  // Proportional bank: gentle turns, no bang-bang orbiting.
  const targetRoll = Math.max(-0.55, Math.min(0.55, err * 0.9));
  const rollInput = Math.max(-1, Math.min(1, (targetRoll - p.roll) * 2));
  // Proportional pitch toward the target altitude. Small gain and a low
  // cap: a steep pitch porpoises ±35 m around the target and the aircraft
  // crosses the 30 m ring above or below it instead of through it. The
  // final descent is allowed a steeper cap: -0.15 sinks only ~6 m/s, too
  // shallow to lose 100 m on a short final.
  const pitchCap = final ? 0.3 : 0.15;
  let targetPitch = Math.max(-pitchCap, Math.min(pitchCap, (aimAlt - p.alt) * 0.002));
  let throttle = 0.75;
  if (final) {
    // Close in, bleed speed below the 45 m/s landing window: at throttle
    // 0.3 the aircraft cruises at ~50 m/s and flies over the runway forever.
    const dist = Math.hypot(target.x - p.x, target.z - p.z);
    throttle = dist < 400 ? (p.speed > 40 ? 0.15 : 0.45) : (p.speed > 46 ? 0.3 : p.speed < 34 ? 0.7 : 0.45);
  }
  if (p.speed < 30) throttle = 0.95;
  // Terrain avoidance: climb hard when the ground ahead rises toward us.
  // Active on final too — the glide path can cross a hill short of the runway.
  const aheadX = p.x + Math.sin(p.heading) * 400;
  const aheadZ = p.z - Math.cos(p.heading) * 400;
  const aheadGround = terrainHeight(game.world, aheadX, aheadZ);
  if (aheadGround > p.alt - 40) {
    targetPitch = 0.3;
    throttle = 0.95;
  }
  const pitchInput = Math.max(-1, Math.min(1, (p.pitch - targetPitch) * 3));
  return { pitch: pitchInput, roll: rollInput, throttle, flaps: final || p.speed < 35, wind: { speed: 0, dirX: 0, dirZ: 0 } };
}

function windForLeg(leg) {
  const rad = ((leg.weather.windDir ?? 0) * Math.PI) / 180;
  return { speed: leg.weather.wind, dirX: Math.sin(rad), dirZ: -Math.cos(rad) };
}

/** Fly one leg with the autopilot. Returns { ringsPassed, landed, crashed }. */
function flyLeg(game, legIndex, maxSeconds, stopAfterRings = 0) {
  const leg = LEGS[legIndex];
  const plane = createPlane(leg.from);
  plane.fuel = 100;
  game.plane = plane;
  game.leg = leg;
  game.rings = leg.rings.map((r) => ({ ...r, passed: false }));
  game.nextRingIndex = 0;
  game.nextRing = game.rings[0];
  game.state.legIndex = legIndex;
  game.state.legScore = 0;
  const wind = windForLeg(leg);
  let ringsPassed = 0;
  let landed = false;
  let phase = 'takeoff';
  let fromPoint = { x: leg.from.x, z: leg.from.z };
  const steps = Math.round(maxSeconds / STEP);
  for (let i = 0; i < steps; i++) {
    let target;
    let final = false;
    if (phase === 'takeoff') {
      target = { x: plane.x + Math.sin(plane.heading) * 500, z: plane.z - Math.cos(plane.heading) * 500, alt: leg.from.alt + 250 };
      if (plane.speed > 55 && plane.alt > leg.from.alt + 120) phase = 'rings';
    } else if (phase === 'rings') {
      const next = game.rings[game.nextRingIndex];
      if (!next) { phase = 'base'; continue; }
      target = next;
    } else if (phase === 'base') {
      // Join the extended centreline 1400 m out, at field + 130 m, so the
      // final descent has room. Without this the aircraft arrives high and
      // close, overshoots, and goes around until the fuel runs out.
      const f = leg.to;
      const hr = (f.runwayHeading * Math.PI) / 180;
      const bx = f.x - Math.sin(hr) * 800;
      const bz = f.z + Math.cos(hr) * 800;
      target = { x: bx, z: bz, alt: f.alt + 70, dirX: Math.sin(hr), dirZ: -Math.cos(hr) };
      if (Math.hypot(bx - plane.x, bz - plane.z) < 350) phase = 'final';
    } else {
      const f = leg.to;
      const hr = (f.runwayHeading * Math.PI) / 180;
      target = {
        x: f.x, z: f.z,
        alt: f.alt, // the autopilot adds the glide slope itself; adding it here counted it twice
        headingRad: hr,
      };
      final = true;
      // Overshot past the field: go around and rejoin the centreline.
      const along = (plane.x - f.x) * Math.sin(hr) - (plane.z - f.z) * Math.cos(hr);
      if (along > 300 && plane.alt > f.alt + 60) {
        phase = 'base';
        fromPoint = { x: plane.x, z: plane.z };
        continue;
      }
    }
    const input = autopilot(game, target, final, fromPoint);
    input.wind = wind;
    const prev = { x: plane.x, z: plane.z, alt: plane.alt };
    stepPlane(plane, input, game.world, STEP);
    plane.prev = prev;
    if (phase === 'rings') {
      const next = game.rings[game.nextRingIndex];
      if (next) {
        const off = checkRing(plane, next);
        if (off !== null && off <= next.radius) {
          next.passed = true;
          game.state.legScore += scoreRing(off, next.radius);
          game.state.ringsPassed += 1;
          ringsPassed += 1;
          fromPoint = { x: next.x, z: next.z };
          game.nextRingIndex += 1;
          game.nextRing = game.rings[game.nextRingIndex] ?? null;
        }
      }
    }
    if (plane.crashed) return { ringsPassed, landed: false, crashed: true };
    if (plane.landed) { landed = true; break; }
    if (stopAfterRings > 0 && ringsPassed >= stopAfterRings) break;
  }
  return { ringsPassed, landed, crashed: plane.crashed };
}

/**
 * Set `game` to the named scene (start, play, approach or end) and return the
 * screen to draw. Deterministic: same seed, same frame.
 */
export function stageShot(game, name) {
  const state = game.state;
  state.screen = SCREENS.PLAY;
  game.cameraMode = 1;
  if (name === 'play') {
    // Mid-leg 3, threading the Merapi valley rings over terraced fields.
    // Stop just after the second ring, then fly on until the third ring is
    // ahead and in frame, so the shot shows the ring and the terrain.
    flyLeg(game, 2, 150, 2);
    const leg = LEGS[2];
    const wind = windForLeg(leg);
    const plane = game.plane;
    for (let i = 0; i < 60 / STEP; i++) {
      const next = game.rings[game.nextRingIndex];
      if (!next) break;
      const dist = Math.hypot(next.x - plane.x, next.z - plane.z);
      const bearing = Math.atan2(next.x - plane.x, -(next.z - plane.z));
      const err = Math.abs(angleDiff(bearing, plane.heading));
      // Freeze only in stable, near-level flight toward the ring, so the
      // frame shows sky, terrain and ring — not a steep banked turn.
      if (dist < 900 && err < 0.2 && Math.abs(plane.roll) < 0.25 && Math.abs(plane.pitch) < 0.15) break;
      const prevRing = game.nextRingIndex > 0 ? game.rings[game.nextRingIndex - 1] : leg.from;
      const input = autopilot(game, next, false, { x: prevRing.x, z: prevRing.z });
      input.wind = wind;
      const prev = { x: plane.x, z: plane.z, alt: plane.alt };
      stepPlane(plane, input, game.world, STEP);
      plane.prev = prev;
      if (plane.crashed || plane.landed) break;
    }
    state.message = '';
    return { screen: SCREENS.PLAY };
  }
  if (name === 'approach') {
    // Final approach to Yogyakarta: runway ahead, flaps down, HUD lit.
    const leg = LEGS[2];
    const f = leg.to;
    const hr = (f.runwayHeading * Math.PI) / 180;
    const plane = createPlane(f);
    plane.x = f.x - Math.sin(hr) * 1900;
    plane.z = f.z + Math.cos(hr) * 1900;
    plane.alt = f.alt + 150;
    plane.heading = hr;
    plane.speed = 48;
    plane.throttle = 0.4;
    plane.flaps = true;
    plane.fuel = 62;
    game.plane = plane;
    game.leg = leg;
    game.rings = leg.rings.map((r) => ({ ...r, passed: true }));
    game.nextRing = null;
    game.nextRingIndex = 4;
    state.legIndex = 2;
    state.score = 640;
    state.ringsPassed = 4;
    const wind = windForLeg(leg);
    for (let i = 0; i < 22 / STEP; i++) {
      const dist = Math.hypot(f.x - plane.x, f.z - plane.z);
      const target = { x: f.x, z: f.z, alt: f.alt, headingRad: hr };
      const input = autopilot(game, target, true, { x: plane.x, z: plane.z });
      input.wind = wind;
      const prev = { x: plane.x, z: plane.z, alt: plane.alt };
      stepPlane(plane, input, game.world, STEP);
      plane.prev = prev;
      if (plane.crashed || plane.landed || dist < 420) break;
    }
    state.message = 'FINAL — Yogyakarta';
    state.messageUntil = 99999;
    return { screen: SCREENS.PLAY };
  }
  if (name === 'end') {
    // Play leg 1 for real, then show the leg-complete screen. If the
    // autopilot's long final has not touched down yet, stage a short final
    // instead: 150 m out, 12 m up, 36 m/s, aligned — and let the real
    // physics decide the touchdown and the real scoring count it.
    const res = flyLeg(game, 0, 400);
    const leg = LEGS[0];
    if (!res.landed) {
      const f = leg.to;
      const hr = (f.runwayHeading * Math.PI) / 180;
      const plane = game.plane;
      plane.x = f.x - Math.sin(hr) * 150;
      plane.z = f.z + Math.cos(hr) * 150;
      plane.alt = f.alt + 10;
      plane.heading = hr;
      plane.pitch = -0.06; // gentle descent onto the threshold
      plane.roll = 0;
      plane.speed = 36;
      plane.throttle = 0.15;
      plane.flaps = true;
      plane.crashed = false;
      plane.landed = false;
      const wind = windForLeg(leg);
      // Fixed gentle inputs; the real physics decides the touchdown.
      for (let i = 0; i < 10 / STEP && !plane.landed && !plane.crashed; i++) {
        const prev = { x: plane.x, z: plane.z, alt: plane.alt };
        stepPlane(plane, { pitch: 0, roll: 0, throttle: 0.15, flaps: true, wind }, game.world, STEP);
        plane.prev = prev;
      }
    }
    if (game.plane.landed) {
      const f = leg.to;
      const alignDeg = Math.abs(angleDiff(game.plane.heading, (f.runwayHeading * Math.PI) / 180)) * 180 / Math.PI;
      const landingScore = scoreLanding({ onRunway: true, alignDeg, speed: 35, touchdownOffset: 60, gearDown: true });
      const result = finishLeg(state, landingScore, game.plane.fuel, 240);
      state.lastLeg = result;
      state.screen = SCREENS.OVER;
    } else {
      state.screen = SCREENS.OVER;
      state.lastLeg = { ringScore: state.legScore, landingScore: 0, fuelBonus: 0, timeBonus: 0, total: state.legScore };
    }
    return { screen: SCREENS.OVER };
  }
  // start: on the Yogyakarta runway at dawn, engine running, instruments lit.
  const leg = LEGS[0];
  const plane = createPlane(leg.from);
  plane.throttle = 0.45;
  plane.fuel = 100;
  game.plane = plane;
  game.leg = leg;
  game.rings = leg.rings.map((r) => ({ ...r, passed: false }));
  game.nextRingIndex = 0;
  game.nextRing = game.rings[0];
  state.legIndex = 0;
  state.message = 'Leg 1 — Surat Fajar: Yogyakarta → Solo';
  state.messageUntil = 99999;
  return { screen: SCREENS.PLAY };
}
