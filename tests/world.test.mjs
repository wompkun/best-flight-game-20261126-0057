import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, terrainHeight, terrainColor, AIRFIELDS, LEGS, PASSENGERS, UPGRADES, FEATS } from '../game/src/world.js';

test('terrain height is deterministic for the same point', () => {
  const w = createWorld(20261126);
  const a = terrainHeight(w, 1234, -567);
  const b = terrainHeight(w, 1234, -567);
  assert.equal(a, b);
});

test('two worlds with the same seed are identical', () => {
  const w1 = createWorld(20261126);
  const w2 = createWorld(20261126);
  assert.equal(terrainHeight(w1, 3000, 2000), terrainHeight(w2, 3000, 2000));
});

test('Merapi peak rises above 1500 m', () => {
  const w = createWorld(20261126);
  const peak = terrainHeight(w, w.merapi.x, w.merapi.z);
  assert.ok(peak > 1500, `Merapi peak ${peak} should exceed 1500 m`);
});

test('sea exists near the map edge (height below 0)', () => {
  const w = createWorld(20261126);
  let foundSea = false;
  for (let x = -5800; x <= 5800; x += 400) {
    for (let z = -5800; z <= 5800; z += 400) {
      if (terrainHeight(w, x, z) < 0) { foundSea = true; break; }
    }
    if (foundSea) break;
  }
  assert.ok(foundSea, 'map should contain sea');
});

test('terrain colors cover sea, beach, terraces, forest and volcano', () => {
  const w = createWorld(20261126);
  const seen = new Set();
  for (let x = -5800; x <= 5800; x += 200) {
    for (let z = -5800; z <= 5800; z += 200) {
      seen.add(terrainColor(w, x, z));
    }
  }
  for (const kind of ['sea', 'beach', 'terraces', 'forest', 'volcano']) {
    assert.ok(seen.has(kind), `terrain should include ${kind}, saw: ${[...seen].join(',')}`);
  }
});

test('exactly 5 airfields with a runway heading each', () => {
  assert.equal(AIRFIELDS.length, 5);
  for (const f of AIRFIELDS) {
    assert.ok(f.name.length > 0);
    assert.ok(typeof f.runwayHeading === 'number');
    assert.ok(typeof f.x === 'number' && typeof f.z === 'number');
  }
});

test('7 legs carry 24 rings in total', () => {
  assert.equal(LEGS.length, 7);
  const total = LEGS.reduce((n, leg) => n + leg.rings.length, 0);
  assert.equal(total, 24);
  for (const leg of LEGS) {
    assert.ok(leg.rings.length >= 3 && leg.rings.length <= 4);
    assert.ok(leg.weather, 'each leg has weather');
    assert.ok(leg.passengers.length >= 1, 'each leg carries passengers');
  }
});

test('12 named passengers and the inspector on the final leg', () => {
  assert.equal(PASSENGERS.length, 12);
  for (const p of PASSENGERS) assert.ok(p.name && p.story);
  const finalLeg = LEGS[6];
  assert.ok(finalLeg.passengers.some((p) => p.role === 'inspector'), 'final leg carries the inspector');
});

test('4 upgrades and 20 feats', () => {
  assert.equal(UPGRADES.length, 4);
  assert.equal(FEATS.length, 20);
});

test('every ring sits above its terrain', () => {
  const w = createWorld(20261126);
  for (const leg of LEGS) {
    for (const ring of leg.rings) {
      const ground = terrainHeight(w, ring.x, ring.z);
      assert.ok(ring.alt > ground + 20, `ring at (${ring.x},${ring.z}) alt ${ring.alt} must clear ground ${ground}`);
    }
  }
});
