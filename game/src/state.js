// Scoring and campaign state. The scoring functions are pure so the Node
// tests can pin them; the GameState below wires them into the live game.
import { CONFIG } from './config.js';
import { LEGS, UPGRADES } from './world.js';

export const SCREENS = {
  TITLE: 'title',
  BRIEFING: 'briefing',
  PLAY: 'play',
  SHOP: 'shop',
  OVER: 'over',
  COMPLETE: 'complete',
  ENDLESS: 'endless',
};

/** Ring score: 100 dead centre, ~25 at the rim, 0 outside. */
export function scoreRing(offset, radius = CONFIG.ringRadius) {
  if (offset === null || offset === undefined || offset > radius) return 0;
  const t = offset / radius;
  return Math.round(100 * (1 - 0.85 * t * t));
}

/** Landing score 0..100. Grass (off-runway) is a crash: 0. */
export function scoreLanding({ onRunway, alignDeg, speed, touchdownOffset, gearDown }) {
  if (!onRunway) return 0;
  let s = 100;
  s -= Math.min(60, alignDeg * 1.5);
  s -= Math.max(0, speed - 34) * 1.5;
  s -= Math.min(25, Math.abs(touchdownOffset) / 20);
  if (!gearDown) s -= 30;
  return Math.max(0, Math.round(s));
}

export function createGameState() {
  return {
    screen: SCREENS.TITLE,
    mode: 'campaign', // or 'endless'
    legIndex: 0,
    ringIndex: 0,
    score: 0,
    legScore: 0,
    ringsPassed: 0,
    totalRings: 0,
    money: 0,
    upgradesOwned: [],
    feats: new Set(),
    message: '',
    messageUntil: 0,
    legStartTime: 0,
    lowFlyTime: 0,
    startTime: 0,
    best: 0,
  };
}

export function currentLeg(state) {
  return state.mode === 'endless' ? null : LEGS[state.legIndex];
}

export function legBriefing(state) {
  const leg = currentLeg(state);
  if (!leg) return null;
  return {
    title: `Leg ${leg.index + 1} — ${leg.name}`,
    route: `${leg.from.city} → ${leg.to.city}`,
    weather: leg.weather.name,
    cargo: leg.cargo,
    passengers: leg.passengers,
    rings: leg.rings.length,
  };
}

/** Award money for a finished leg; returns the breakdown for the shop screen. */
export function finishLeg(state, landingScore, fuelLeft, seconds) {
  const ringScore = state.legScore;
  const fuelBonus = Math.round(fuelLeft * 2);
  const timeBonus = seconds < 180 ? 150 : seconds < 240 ? 80 : 0;
  const total = ringScore + landingScore + fuelBonus + timeBonus;
  state.score += total;
  state.money += Math.round(total / 2);
  if (landingScore >= 90) state.feats.add('smooth');
  if (fuelLeft > 40) state.feats.add('fuel-saver');
  if (seconds < 180) state.feats.add('speedster');
  return { ringScore, landingScore, fuelBonus, timeBonus, total };
}

export function buyUpgrade(state, id) {
  const up = UPGRADES.find((u) => u.id === id);
  if (!up || state.upgradesOwned.includes(id) || state.money < up.cost) return false;
  state.money -= up.cost;
  state.upgradesOwned.push(id);
  if (state.upgradesOwned.length === 4) state.feats.add('upgrader');
  return true;
}

export function awardFeat(state, id) {
  if (!state.feats.has(id)) { state.feats.add(id); return true; }
  return false;
}
