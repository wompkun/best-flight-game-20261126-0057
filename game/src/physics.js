// Simple arcade flight physics: throttle, drag, lift, stall, banked turns,
// wind drift and fuel. Pure functions over a plain state object, so the
// same code runs in the browser and in the Node tests.
import { CONFIG } from './config.js';
import { terrainHeight, fieldAt, ringPassDistance } from './world.js';

/** A fresh aircraft sitting at the threshold of `field`'s runway, facing its runway heading. */
export function createPlane(field) {
  let x = 0; let z = 0; let alt = 600; let heading = 0;
  if (field) {
    const hr = (field.runwayHeading * Math.PI) / 180;
    // Start near the threshold so the whole runway stretches ahead.
    const back = field.runwayLength / 2 - 80;
    x = field.x - Math.sin(hr) * back;
    z = field.z + Math.cos(hr) * back;
    alt = field.alt + 2;
    heading = hr;
  }
  return {
    x, z, alt, heading,
    pitch: 0, // radians, positive = nose up
    roll: 0, // radians, positive = bank right
    speed: 0,
    throttle: 0,
    fuel: CONFIG.fuelCapacity,
    flaps: false,
    crashed: false,
    landed: false,
    damage: 0,
    upgrades: { engine: false, wings: false, tank: false, instruments: false },
  };
}

function stallSpeed(plane) {
  let v = plane.flaps ? CONFIG.stallSpeedFlaps : CONFIG.stallSpeed;
  if (plane.upgrades.wings) v -= 4;
  return v;
}

/**
 * Advance the plane one step. `input` is { pitch: -1..1 (pull up is -1),
 * roll: -1..1, throttle: 0..1, flaps: bool, wind: { speed, dirX, dirZ } }.
 * `world` supplies terrain and runways. Mutates and returns the plane.
 */
export function stepPlane(plane, input, world, dt) {
  if (plane.crashed || plane.landed) return plane;
  const prevX = plane.x; const prevZ = plane.z; const prevAlt = plane.alt;
  // Stall is judged on the speed the step starts with: a slow aircraft sinks
  // even while it is still accelerating out of the stall.
  const speedBefore = plane.speed;
  const stalled = speedBefore < stallSpeed(plane);

  // --- throttle & speed ---
  const targetThrottle = input.throttle ?? plane.throttle;
  plane.throttle += (targetThrottle - plane.throttle) * Math.min(1, dt * 2);
  plane.flaps = !!input.flaps;
  const thrust = CONFIG.thrust * (plane.upgrades.engine ? 1.12 : 1) * plane.throttle;
  const drag = CONFIG.drag * plane.speed * plane.speed + 0.6;
  let accel = thrust - drag;
  // Pitch trades speed for altitude and back.
  accel -= Math.sin(plane.pitch) * CONFIG.gravity * 0.55;
  plane.speed = Math.max(0, plane.speed + accel * dt);

  // --- attitude ---
  const pitchRate = 0.9;
  const rollRate = 1.6;
  plane.pitch += (input.pitch ?? 0) * -pitchRate * dt * 0.5;
  plane.pitch = Math.max(-0.45, Math.min(0.45, plane.pitch));
  plane.roll += (input.roll ?? 0) * rollRate * dt;
  plane.roll = Math.max(-1.1, Math.min(1.1, plane.roll));
  // Roll bleeds back toward level when the stick is centred.
  if (!(input.roll ?? 0)) plane.roll *= Math.max(0, 1 - dt * 0.8);
  // Bank turns the aircraft; turn rate grows with bank and speed.
  plane.heading += Math.sin(plane.roll) * CONFIG.turnRate * (0.4 + plane.speed / 90) * dt;

  // --- lift, climb, stall ---
  const stall = stallSpeed(plane);
  const liftFactor = Math.min(1, (plane.speed / stall) * (plane.speed / stall));
  const climb = Math.sin(plane.pitch) * plane.speed * liftFactor;
  const groundNow = terrainHeight(world, plane.x, plane.z);
  const airborne = plane.alt > groundNow + 5;
  const canFly = plane.speed > stall * 0.9;
  if (stalled && airborne) {
    // Stalled: the nose drops and the aircraft sinks.
    plane.alt -= (stall - speedBefore) * 1.4 * dt + 2 * dt;
    plane.pitch = Math.max(plane.pitch - 0.15 * dt, -0.3);
  } else if (canFly) {
    // Lift acts whenever the wings have airflow — including the takeoff
    // roll, or the aircraft could never leave the runway.
    plane.alt += climb * dt;
  }
  if (plane.alt < 2) plane.alt = 2;

  // --- motion over the ground, plus wind drift ---
  const vx = Math.sin(plane.heading) * plane.speed;
  const vz = -Math.cos(plane.heading) * plane.speed;
  let wx = 0; let wz = 0;
  if (input.wind) { wx = input.wind.dirX * input.wind.speed; wz = input.wind.dirZ * input.wind.speed; }
  plane.x += (vx + wx) * dt;
  plane.z += (vz + wz) * dt;

  // --- fuel ---
  const capacity = CONFIG.fuelCapacity + (plane.upgrades.tank ? 40 : 0);
  plane.fuel = Math.max(0, plane.fuel - CONFIG.fuelBurnFull * plane.throttle * dt);
  plane.fuelCapacity = capacity;
  if (plane.fuel <= 0 && plane.throttle > 0) plane.throttle = 0;

  // --- ground contact ---
  const ground = terrainHeight(world, plane.x, plane.z);
  if (plane.alt <= ground + 1) {
    plane.alt = ground + 1;
    if (plane.speed < 5) return plane; // sitting on the ground: not a landing, not a crash
    const field = fieldAt(world, plane.x, plane.z);
    const align = Math.abs(angleDiff(plane.heading, field ? (field.runwayHeading * Math.PI) / 180 : 0));
    const onRunway = !!field && Math.abs(align) < 0.35;
    if (onRunway && plane.speed < 45 && Math.abs(plane.pitch) < 0.25) {
      plane.landed = true;
      plane.speed = Math.max(0, plane.speed - 30 * dt);
    } else {
      plane.crashed = true;
      plane.damage = 100;
    }
  }
  plane.prev = { x: prevX, z: prevZ, alt: prevAlt };
  return plane;
}

/** Smallest absolute difference between two headings, in radians. */
export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** Check the segment the plane just flew against a ring; returns the pass offset or null. */
export function checkRing(plane, ring) {
  if (!plane.prev) return null;
  return ringPassDistance(plane.prev, plane, ring);
}
