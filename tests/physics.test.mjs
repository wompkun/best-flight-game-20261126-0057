import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlane, stepPlane } from '../game/src/physics.js';
import { createWorld, terrainHeight } from '../game/src/world.js';

const world = createWorld(20261126);
const noInput = { pitch: 0, roll: 0, throttle: 0.6, flaps: false, wind: 0 };

function levelPlane(overrides = {}) {
  const p = createPlane();
  // Start over Yogyakarta, 600 m above the local ground — (0,0) sits on
  // Merapi's skirt and would crash on the first step.
  p.x = -3400; p.z = 1200; p.alt = terrainHeight(world, -3400, 1200) + 600;
  p.heading = 0; p.pitch = 0; p.roll = 0;
  p.speed = 60; p.throttle = 0.6; p.fuel = 100;
  Object.assign(p, overrides);
  return p;
}

test('stall below 28 m/s loses altitude', () => {
  const p = levelPlane({ speed: 20, throttle: 0.3 });
  const before = p.alt;
  stepPlane(p, noInput, world, 1);
  assert.ok(p.alt < before, `alt should fall when stalled, was ${before} -> ${p.alt}`);
});

test('flaps lower the stall speed to about 22 m/s', () => {
  const p = levelPlane({ speed: 24, throttle: 0.5 });
  const input = { ...noInput, flaps: true };
  const before = p.alt;
  stepPlane(p, input, world, 1);
  assert.ok(p.alt >= before - 1, `with flaps at 24 m/s alt should hold, was ${before} -> ${p.alt}`);
});

test('bank 30 degrees turns the heading', () => {
  const p = levelPlane();
  const input = { ...noInput, roll: 1 };
  const h0 = p.heading;
  for (let i = 0; i < 30; i++) stepPlane(p, input, world, 1 / 30);
  assert.ok(Math.abs(p.heading - h0) > 0.05, `heading should change, ${h0} -> ${p.heading}`);
});

test('throttle 0 bleeds speed', () => {
  const p = levelPlane({ speed: 60 });
  const input = { ...noInput, throttle: 0 };
  for (let i = 0; i < 60; i++) stepPlane(p, input, world, 1 / 30);
  assert.ok(p.speed < 55, `speed should bleed, got ${p.speed}`);
});

test('fuel burns at full throttle and not at throttle 0', () => {
  const p1 = levelPlane({ throttle: 1 });
  const p2 = levelPlane({ throttle: 0 });
  stepPlane(p1, { ...noInput, throttle: 1 }, world, 10);
  stepPlane(p2, { ...noInput, throttle: 0 }, world, 10);
  assert.ok(p1.fuel < 100, 'fuel should burn at full throttle');
  assert.equal(p2.fuel, 100, 'fuel should not burn at throttle 0');
});

test('climbing with pitch up trades speed for altitude', () => {
  const p = levelPlane({ speed: 70 });
  const input = { ...noInput, pitch: -1, throttle: 0.6 };
  const a0 = p.alt; const s0 = p.speed;
  for (let i = 0; i < 60; i++) stepPlane(p, input, world, 1 / 30);
  assert.ok(p.alt > a0 + 5, `should climb, ${a0} -> ${p.alt}`);
  assert.ok(p.speed < s0, `should lose speed climbing, ${s0} -> ${p.speed}`);
});

test('plane stays above terrain when flying level at 600 m', () => {
  const p = levelPlane({ heading: Math.PI }); // south, away from Merapi's skirt
  for (let i = 0; i < 300; i++) stepPlane(p, noInput, world, 1 / 30);
  assert.ok(p.alt > terrainHeight(world, p.x, p.z) + 10, 'should stay airborne');
  assert.equal(p.crashed, false);
});
