import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreRing, scoreLanding } from '../game/src/state.js';

test('ring centre pass scores 100', () => {
  assert.equal(scoreRing(0, 30), 100);
});

test('ring edge pass scores about 25', () => {
  const s = scoreRing(28, 30);
  assert.ok(s >= 20 && s <= 30, `edge score ${s} should be near 25`);
});

test('ring miss scores 0', () => {
  assert.equal(scoreRing(45, 30), 0);
});

test('perfect landing scores above 80', () => {
  const s = scoreLanding({ onRunway: true, alignDeg: 2, speed: 32, touchdownOffset: 40, gearDown: true });
  assert.ok(s > 80, `perfect landing scored ${s}`);
});

test('grass landing is a crash, score 0', () => {
  const s = scoreLanding({ onRunway: false, alignDeg: 2, speed: 32, touchdownOffset: 40, gearDown: true });
  assert.equal(s, 0);
});

test('fast or misaligned landing scores low', () => {
  const fast = scoreLanding({ onRunway: true, alignDeg: 3, speed: 70, touchdownOffset: 40, gearDown: true });
  const crooked = scoreLanding({ onRunway: true, alignDeg: 40, speed: 32, touchdownOffset: 40, gearDown: true });
  assert.ok(fast < 50, `fast landing scored ${fast}`);
  assert.ok(crooked < 50, `crooked landing scored ${crooked}`);
});
