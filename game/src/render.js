// Canvas 2D pseudo-3D renderer: dawn sky, projected heightmap terrain,
// rings, runways, the aircraft sprite, lit instruments and screens.
// One job: turn the game state into a frame. No game logic lives here.
import { terrainHeight, terrainColor, AIRFIELDS } from './world.js';
import { SCREENS } from './state.js';
import { fbm2 } from './random.js';

export const SCREEN_TITLE = SCREENS.TITLE;
export const SCREEN_PLAY = SCREENS.PLAY;
export const SCREEN_OVER = SCREENS.OVER;

const SKY_TOP = '#2c3a67';
const SKY_MID = '#e8875a';
const SKY_HORIZON = '#ffd9a0';
const HAZE = '#f7c489';

const ROWS = 40;
const COLS = 48;
const FOV = 1.15; // radians, horizontal-ish field of view
const FAR = 4200;

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

/** Project a world point into screen space. Returns null when behind the camera. */
export function project(cam, px, pz, palt, w, h) {
  const dx = px - cam.x; const dz = pz - cam.z;
  const fx = Math.sin(cam.heading); const fz = -Math.cos(cam.heading);
  const rx = Math.cos(cam.heading); const rz = Math.sin(cam.heading);
  const fwd = dx * fx + dz * fz;
  if (fwd < 8) return null;
  const right = dx * rx + dz * rz;
  const scale = (w / 2) / Math.tan(FOV / 2);
  const sx = w / 2 + (right * scale) / fwd;
  const sy = cam.horizonY - ((palt - cam.alt) * scale) / fwd;
  return { x: sx, y: sy, depth: fwd, scale: scale / fwd };
}

function cameraFor(game) {
  const plane = game.plane;
  const mode = game.cameraMode || 1;
  const back = mode === 2 ? 2 : 15;
  const up = mode === 2 ? 2.5 : 5;
  const fx = Math.sin(plane.heading); const fz = -Math.cos(plane.heading);
  const yaw = (game.input?.camYaw ?? 0) + plane.roll * 0.15;
  const heading = plane.heading + yaw;
  const pitch = plane.pitch + (game.input?.camPitch ?? 0);
  const rawHorizon = game.h / 2 - Math.tan(pitch) * (game.w / 2) / Math.tan(FOV / 2) * 0.6 - (mode === 2 ? 40 : 0);
  // The camera never fights the pilot: keep some sky and some ground in frame.
  const horizonY = Math.max(game.h * 0.15, Math.min(game.h * 0.85, rawHorizon));
  return {
    x: plane.x - fx * back,
    z: plane.z - fz * back,
    alt: plane.alt + up,
    heading,
    horizonY,
  };
}

function drawSky(ctx, game, cam) {
  const { w, h } = game;
  const g = ctx.createLinearGradient(0, 0, 0, cam.horizonY + 40);
  g.addColorStop(0, SKY_TOP);
  g.addColorStop(0.55, SKY_MID);
  g.addColorStop(1, SKY_HORIZON);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, cam.horizonY + 60);
  // Low dawn sun, fixed to the east so the light is consistent.
  const sunAngle = Math.atan2(Math.sin(1.35 - cam.heading), Math.cos(1.35 - cam.heading));
  const sunX = w / 2 + Math.tan(sunAngle) * (w / 2) * 1.4;
  const sunY = cam.horizonY - 60;
  if (sunX > -120 && sunX < w + 120) {
    const sg = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
    sg.addColorStop(0, 'rgba(255,236,180,0.95)');
    sg.addColorStop(0.35, 'rgba(255,180,110,0.55)');
    sg.addColorStop(1, 'rgba(255,160,90,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(sunX - 140, sunY - 140, 280, 280);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(sunX, sunY, 26, 0, Math.PI * 2); ctx.fill();
  }
  // A few soft clouds, placed in the world so they stay put; only above the horizon.
  ctx.fillStyle = 'rgba(255,244,224,0.75)';
  for (const c of game.clouds) {
    const p = project(cam, c.x, c.z, c.alt, w, h);
    if (!p || p.y > cam.horizonY - 12) continue;
    const r = 60 * p.scale * 0.02 + 18;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 2.2, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

const TERRAIN_RGB = {
  sea: [46, 111, 142],
  beach: [232, 217, 160],
  terraces: [127, 174, 78],
  forest: [63, 112, 49],
  volcano: [107, 90, 82],
  town: [201, 177, 138],
};

function terrainShade(kind, x, z, depth, fog, height) {
  const base = TERRAIN_RGB[kind];
  // One continuous colour per kind, varied smoothly by noise and — for the
  // paddies — by soft altitude bands. Discrete palette steps are what made
  // the ground read as giant blocks.
  let bright = 0.86 + 0.28 * fbm2(x / 240 + 7, z / 240 + 3, 99, 4);
  if (kind === 'terraces') bright *= 0.96 + 0.08 * (0.5 + 0.5 * Math.sin(height / 14));
  if (kind === 'volcano') bright *= height > 1800 ? 0.85 : 1.0;
  if (kind === 'sea') bright *= 0.92 + 0.16 * fbm2(x / 120 + 31, z / 120 + 17, 7, 3);
  let r = Math.min(255, Math.round(base[0] * bright));
  let g = Math.min(255, Math.round(base[1] * bright));
  let b = Math.min(255, Math.round(base[2] * bright));
  if (fog > 0.02) {
    // Blend toward haze with distance.
    const f = Math.min(0.45, fog * (0.05 + (depth / FAR) * 0.35));
    const hr = 247; const hg = 196; const hb = 137;
    r = Math.round(r + (hr - r) * f);
    g = Math.round(g + (hg - g) * f);
    b = Math.round(b + (hb - b) * f);
  }
  return `rgb(${r},${g},${b})`;
}

function drawTerrain(ctx, game, cam) {
  const { w, h, world } = game;
  const fog = game.leg?.weather?.fog ?? 0.2;
  const scale = (w / 2) / Math.tan(FOV / 2);
  const depths = [];
  for (let i = 0; i < ROWS; i++) {
    const t = i / (ROWS - 1);
    depths.push(30 + Math.pow(t, 2.2) * (FAR - 30));
  }
  // Project the grid once, far to near, then fill quads near to far.
  const grid = [];
  for (let i = 0; i < ROWS; i++) {
    const d = depths[i];
    const halfW = d * Math.tan(FOV / 2) * 1.25;
    const row = [];
    const fx = Math.sin(cam.heading); const fz = -Math.cos(cam.heading);
    const rx = Math.cos(cam.heading); const rz = Math.sin(cam.heading);
    for (let j = 0; j < COLS; j++) {
      const across = -halfW + (2 * halfW * j) / (COLS - 1);
      const wx = cam.x + fx * d + rx * across;
      const wz = cam.z + fz * d + rz * across;
      const ground = terrainHeight(world, wx, wz);
      const kind = terrainColor(world, wx, wz);
      const sy = cam.horizonY - ((ground - cam.alt) * scale) / d;
      const sx = w / 2 + (across * scale) / d;
      row.push({ sx, sy, kind, x: wx, z: wz, d, h: ground });
    }
    grid.push(row);
  }
  // Fill the ground below the horizon first, then quads far -> near.
  ctx.fillStyle = terrainShade('forest', 0, 0, FAR, fog, 100);
  ctx.fillRect(0, cam.horizonY, w, h - cam.horizonY);
  for (let i = ROWS - 1; i > 0; i--) {
    const near = grid[i - 1]; const far = grid[i];
    for (let j = 0; j < COLS - 1; j++) {
      const a = far[j]; const b = far[j + 1]; const c = near[j + 1]; const d2 = near[j];
      ctx.fillStyle = terrainShade(a.kind, a.x, a.z, a.d, fog, a.h);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.lineTo(c.sx, c.sy); ctx.lineTo(d2.sx, d2.sy);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawRunways(ctx, game, cam) {
  const { w, h } = game;
  for (const f of AIRFIELDS) {
    const headingRad = (f.runwayHeading * Math.PI) / 180;
    const dx = Math.sin(headingRad); const dz = -Math.cos(headingRad);
    const px = Math.cos(headingRad); const pz = Math.sin(headingRad);
    const L = f.runwayLength / 2; const Wd = 22;
    // Draw the strip in short segments: a corner behind the camera must not
    // hide the whole runway.
    const SEG = 60;
    for (let s = -L; s < L; s += SEG) {
      const s2 = Math.min(L, s + SEG);
      const corners = [
        [f.x + dx * s + px * Wd, f.z + dz * s + pz * Wd],
        [f.x + dx * s - px * Wd, f.z + dz * s - pz * Wd],
        [f.x + dx * s2 - px * Wd, f.z + dz * s2 - pz * Wd],
        [f.x + dx * s2 + px * Wd, f.z + dz * s2 + pz * Wd],
      ];
      const pts = corners.map(([x, z]) => project(cam, x, z, f.alt + 1, w, h));
      if (pts.some((p) => !p)) continue;
      ctx.fillStyle = '#33343a';
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath(); ctx.fill();
    }
    // Centreline dashes.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let s = -L + 40; s < L - 20; s += 80) {
      const p1 = project(cam, f.x + dx * s, f.z + dz * s, f.alt + 1.5, w, h);
      const p2 = project(cam, f.x + dx * (s + 40), f.z + dz * (s + 40), f.alt + 1.5, w, h);
      if (p1 && p2) { ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); }
    }
    ctx.stroke();
    // Airfield label.
    const lp = project(cam, f.x, f.z, f.alt + 30, w, h);
    if (lp && lp.depth < 3000) {
      ctx.fillStyle = 'rgba(20,24,40,0.85)';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${f.city} · ${f.code}`, lp.x, lp.y);
    }
  }
}

function drawRings(ctx, game, cam) {
  const { w, h } = game;
  const rings = game.rings || [];
  const sorted = rings.map((r, i) => ({ r, i })).sort((a, b) => {
    const da = Math.hypot(a.r.x - cam.x, a.r.z - cam.z);
    const db = Math.hypot(b.r.x - cam.x, b.r.z - cam.z);
    return db - da;
  });
  for (const { r, i } of sorted) {
    if (r.passed) continue;
    const p = project(cam, r.x, r.z, r.alt, w, h);
    if (!p || p.depth < 10) continue;
    const rad = r.radius * p.scale;
    if (rad < 2) continue;
    const isNext = i === game.nextRingIndex;
    ctx.save();
    ctx.translate(p.x, p.y);
    // The ring faces the pilot: squash it by the viewing angle.
    const squash = 0.92;
    ctx.scale(1, squash);
    ctx.lineWidth = Math.max(3, rad * 0.16);
    ctx.strokeStyle = isNext ? '#ff7a1a' : 'rgba(255,255,255,0.4)';
    ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = Math.max(1.5, rad * 0.05);
    ctx.strokeStyle = isNext ? '#ffd23e' : 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    if (isNext) {
      ctx.fillStyle = '#ffd23e';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`RING ${i + 1} · ${Math.round(p.depth)} m`, p.x, p.y - rad - 10);
    }
  }
}

function drawPlane(ctx, game) {
  const { w, h, plane } = game;
  if (game.cameraMode === 2) { drawCockpitFrame(ctx, game); return; }
  const cx = w / 2;
  const cy = h * 0.78;
  const bank = plane.roll;
  const scale = 1 + (game.input?.camZoom ?? 0);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(bank * 0.9);
  ctx.scale(scale, scale);
  // Wings (seen from behind-above), with red/green nav lights.
  ctx.fillStyle = '#e8542f';
  ctx.beginPath();
  ctx.moveTo(-118, 6); ctx.lineTo(-14, -6); ctx.lineTo(-14, 10); ctx.lineTo(-118, 22); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(118, 6); ctx.lineTo(14, -6); ctx.lineTo(14, 10); ctx.lineTo(118, 22); ctx.closePath(); ctx.fill();
  // Fuselage tapering away from the camera.
  const fg = ctx.createLinearGradient(0, 34, 0, -58);
  fg.addColorStop(0, '#f4ede0'); fg.addColorStop(1, '#d8c9a8');
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(-13, 34); ctx.lineTo(-9, -52); ctx.quadraticCurveTo(0, -62, 9, -52); ctx.lineTo(13, 34);
  ctx.quadraticCurveTo(0, 42, -13, 34); ctx.closePath(); ctx.fill();
  // Tail fin + stabilisers.
  ctx.fillStyle = '#2f5d8a';
  ctx.beginPath(); ctx.moveTo(-4, -50); ctx.lineTo(-4, -78); ctx.lineTo(10, -56); ctx.lineTo(8, -48); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8542f';
  ctx.beginPath(); ctx.moveTo(-34, -44); ctx.lineTo(-8, -48); ctx.lineTo(-8, -40); ctx.lineTo(-34, -38); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(34, -44); ctx.lineTo(8, -48); ctx.lineTo(8, -40); ctx.lineTo(34, -38); ctx.closePath(); ctx.fill();
  // Cockpit windows, catching the dawn light.
  ctx.fillStyle = '#1d2f45';
  ctx.beginPath(); ctx.ellipse(0, -34, 7, 9, 0, 0, Math.PI * 2); ctx.fill();
  // Registration.
  ctx.fillStyle = '#2f3a4a';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PK-MDR', 0, 22);
  // Nav lights.
  ctx.fillStyle = '#ff3b30'; ctx.beginPath(); ctx.arc(-118, 14, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#34c759'; ctx.beginPath(); ctx.arc(118, 14, 4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawCockpitFrame(ctx, game) {
  const { w, h } = game;
  // Glareshield + panel bottom, instruments lit amber.
  ctx.fillStyle = '#1c1a17';
  ctx.beginPath();
  ctx.moveTo(0, h); ctx.lineTo(0, h - 150); ctx.quadraticCurveTo(w / 2, h - 120, w, h - 150); ctx.lineTo(w, h);
  ctx.closePath(); ctx.fill();
  // Lit gauge cluster on the panel, with live values.
  const headingDeg = ((game.plane.heading * 180) / Math.PI % 360 + 360) % 360;
  const gauges = [
    { x: w * 0.22, label: 'ALT', value: String(Math.round(game.plane.alt)), frac: game.plane.alt / 3000 },
    { x: w * 0.38, label: 'SPD', value: String(Math.round(game.plane.speed * 3.6)), frac: game.plane.speed / 95 },
    { x: w * 0.62, label: 'HDG', value: String(Math.round(headingDeg)).padStart(3, '0'), frac: headingDeg / 360 },
    { x: w * 0.78, label: 'FUEL', value: `${Math.round(game.plane.fuel)}%`, frac: game.plane.fuel / 100 },
  ];
  for (const g of gauges) {
    ctx.fillStyle = '#0d0f12';
    ctx.beginPath(); ctx.arc(g.x, h - 78, 34, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(g.x, h - 78, 34, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(g.x, h - 78, 29, -Math.PI * 0.75, -Math.PI * 0.75 + Math.PI * 1.5 * Math.max(0, Math.min(1, g.frac))); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(g.value, g.x, h - 76);
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.fillText(g.label, g.x, h - 38);
  }
}

function gauge(ctx, x, y, r, label, valueText, frac) {
  ctx.fillStyle = 'rgba(12,16,28,0.82)';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, r - 5, -Math.PI * 0.75, -Math.PI * 0.75 + Math.PI * 1.5 * clamp(frac, 0, 1)); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${Math.round(r * 0.42)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(valueText, x, y - 2);
  ctx.fillStyle = '#ffb347';
  ctx.font = `bold ${Math.round(r * 0.26)}px system-ui, sans-serif`;
  ctx.fillText(label, x, y + r * 0.55);
  ctx.textBaseline = 'alphabetic';
}

function drawHUD(ctx, game) {
  const { w, h, plane, state } = game;
  const headingDeg = ((plane.heading * 180) / Math.PI % 360 + 360) % 360;
  // Top bar: leg, score, fuel.
  ctx.fillStyle = 'rgba(12,16,28,0.72)';
  ctx.fillRect(0, 0, w, 44);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const leg = game.leg;
  ctx.fillText(leg ? `LEG ${leg.index + 1}/7 · ${leg.name}` : 'ENDLESS', 14, 28);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.fillText(`SKOR ${state.score + (state.legScore || 0)}   ·   RING ${state.ringsPassed}/24`, w / 2, 28);
  ctx.textAlign = 'right';
  ctx.fillStyle = plane.fuel < 20 ? '#ff5a4e' : '#fff';
  ctx.fillText(`BAHAN BAKAR ${Math.round(plane.fuel)}%`, w - 14, 28);
  // Compass strip.
  const stripW = 360; const sx = w / 2 - stripW / 2; const sy = 56;
  ctx.fillStyle = 'rgba(12,16,28,0.85)';
  ctx.fillRect(sx - 8, sy - 6, stripW + 16, 30);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'center';
  for (let d = -45; d <= 45; d += 15) {
    const hd = Math.round((headingDeg + d + 360) % 360);
    const x = sx + stripW / 2 + (d / 45) * (stripW / 2);
    const label = hd === 0 ? 'N' : hd === 90 ? 'E' : hd === 180 ? 'S' : hd === 270 ? 'W' : String(hd);
    ctx.fillText(label, x, sy + 14);
  }
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath(); ctx.moveTo(w / 2, sy - 8); ctx.lineTo(w / 2 - 6, sy - 18); ctx.lineTo(w / 2 + 6, sy - 18); ctx.closePath(); ctx.fill();
  // Instruments: altitude, speed, heading. The cockpit camera has its own
  // lit panel, so it skips the HUD gauges instead of drawing both on top
  // of each other.
  if (game.cameraMode !== 2) {
    gauge(ctx, 84, h - 84, 62, 'ALT m', String(Math.round(plane.alt)), clamp(plane.alt / 3000, 0, 1));
    gauge(ctx, 224, h - 84, 62, 'SPD km/h', String(Math.round(plane.speed * 3.6)), clamp(plane.speed / 95, 0, 1));
    gauge(ctx, w - 84, h - 84, 62, 'HDG', String(Math.round(headingDeg)).padStart(3, '0'), headingDeg / 360);
    // Throttle + flaps.
    ctx.fillStyle = 'rgba(12,16,28,0.72)';
    ctx.fillRect(w - 210, h - 168, 126, 58);
    ctx.fillStyle = '#ffb347'; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`THR ${Math.round(plane.throttle * 100)}%`, w - 200, h - 146);
    ctx.fillStyle = '#2a2f42'; ctx.fillRect(w - 200, h - 138, 106, 10);
    ctx.fillStyle = '#ff7a1a'; ctx.fillRect(w - 200, h - 138, 106 * plane.throttle, 10);
    ctx.fillStyle = plane.flaps ? '#7ee081' : '#8a93a6';
    ctx.fillText(plane.flaps ? 'FLAPS ▼ TURUN' : 'FLAPS ▲ NAIK', w - 200, h - 118);
  }
  // Next ring guidance.
  const next = game.nextRing;
  if (next) {
    const dist = Math.hypot(next.x - plane.x, next.z - plane.z);
    const bearing = Math.atan2(next.x - plane.x, -(next.z - plane.z));
    const rel = ((bearing - plane.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    ctx.fillStyle = 'rgba(12,16,28,0.72)';
    ctx.fillRect(14, 92, 210, 58);
    ctx.fillStyle = '#ffd23e'; ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`RING BERIKUT: ${Math.round(dist)} m`, 24, 114);
    ctx.fillStyle = '#fff'; ctx.font = '13px system-ui, sans-serif';
    const dir = Math.abs(rel) < 0.2 ? 'LURUS' : rel > 0 ? `BELOK KANAN ${Math.round((rel * 180) / Math.PI)}°` : `BELOK KIRI ${Math.round((-rel * 180) / Math.PI)}°`;
    ctx.fillText(dir, 24, 138);
  }
  // Stall warning — only while actually airborne.
  const stall = plane.flaps ? 22 : 28;
  const ground = terrainHeight(game.world, plane.x, plane.z);
  if (plane.speed < stall + 4 && plane.alt > ground + 30) {
    ctx.fillStyle = '#ff5a4e';
    ctx.font = 'bold 22px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('⚠ STALL — TAMBAH THROTTLE', w / 2, 120);
  }
  // Message line.
  if (state.message && game.now < state.messageUntil) {
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(state.message, w / 2, 150);
  }
  // Weather + wind readout.
  if (leg) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`${leg.weather.name} · Angin ${leg.weather.wind} m/s`, 14, 66);
  }
  // Rain streaks.
  if ((leg?.weather?.rain ?? 0) > 0.3) {
    ctx.strokeStyle = 'rgba(200,220,255,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 60; i++) {
      const x = ((i * 197 + game.now * 3) % (w + 40)) - 20;
      const y = (i * 131 + game.now * 9) % h;
      ctx.moveTo(x, y); ctx.lineTo(x - 6, y + 22);
    }
    ctx.stroke();
  }
  // Fog wash.
  const fog = leg?.weather?.fog ?? 0.2;
  if (fog > 0.05) {
    ctx.fillStyle = `rgba(247,196,137,${(fog * 0.09).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
}

function panel(ctx, game, lines, title) {
  const { w, h } = game;
  ctx.fillStyle = 'rgba(10,14,26,0.62)';
  ctx.fillRect(0, 0, w, h);
  const pw = Math.min(680, w - 60);
  const ph = Math.min(92 + lines.length * 26 + 30, h - 60);
  const px = (w - pw) / 2; const py = (h - ph) / 2;
  ctx.fillStyle = '#f7ead2';
  ctx.fillRect(px, py, pw, ph);
  ctx.fillStyle = '#2f3a4a';
  ctx.font = 'bold 30px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, w / 2, py + 52);
  ctx.font = '16px system-ui, sans-serif';
  ctx.textAlign = 'left';
  let y = py + 92;
  for (const line of lines) {
    if (line === '') { y += 12; continue; }
    const bold = line.startsWith('**');
    ctx.font = bold ? 'bold 17px system-ui, sans-serif' : '16px system-ui, sans-serif';
    ctx.fillStyle = bold ? '#8a4b1f' : '#2f3a4a';
    ctx.fillText(bold ? line.slice(2) : line, px + 36, y, pw - 72);
    y += 26;
  }
  return { px, py, pw, ph };
}

function drawTitle(ctx, game) {
  const { w, h } = game;
  ctx.fillStyle = 'rgba(10,14,26,0.55)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 64px Georgia, serif';
  ctx.fillText('MERAPI DAWN RUN', w / 2, h * 0.3);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('7 Legs · 24 Rings · 5 Airfields · 12 Passengers · 4 Refits · 20 Feats', w / 2, h * 0.3 + 44);
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillStyle = '#ffe9c4';
  ctx.fillText('Antar surat dan penumpang melintasi Jawa di fajar hari — lewati ring, hemat bahan bakar,', w / 2, h * 0.3 + 84);
  ctx.fillText('mendarat mulus, dan lulus ujian Inspektur Ratna di leg terakhir.', w / 2, h * 0.3 + 110);
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('Tekan ENTER untuk terbang  ·  atau tekan E untuk Endless', w / 2, h * 0.62);
  ctx.fillStyle = '#fff';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('W/S pitch · A/D belok · Shift/Ctrl throttle · F flaps · Mouse seret kamera · 1/2/3 kamera · M suara', w / 2, h * 0.62 + 32);
  if (game.state.best > 0) {
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(`Skor terbaik: ${game.state.best}`, w / 2, h * 0.62 + 60);
  }
}

function drawBriefing(ctx, game) {
  const b = game.briefing;
  if (!b) return;
  const lines = [
    `**Rute: ${b.route}`,
    `Cuaca: ${b.weather} — bawa ${b.cargo}.`,
    `Ring di leg ini: ${b.rings}`,
    '',
    '**Penumpang:',
    ...b.passengers.map((p) => `• ${p.name} — ${p.story}`),
    '',
    'Terbang melewati semua ring, lalu mendarat di landasan tujuan.',
    'Mendarat di rumput = kecelakaan. Kehabisan bahan bakar = darurat.',
    '',
    'Tekan ENTER untuk lepas landas.',
  ];
  panel(ctx, game, lines, b.title);
}

function drawShop(ctx, game) {
  const { state } = game;
  const lines = [
    `**Uang: ${state.money} koin  ·  Skor: ${state.score}`,
    '',
    '**Refit pesawat (tekan 1-4 untuk membeli):',
    ...game.upgrades.map((u, i) => `${i + 1}. ${u.name} — ${u.cost} koin — ${u.desc}${state.upgradesOwned.includes(u.id) ? '  [DIPASANG]' : ''}`),
    '',
    'Tekan ENTER untuk lanjut ke leg berikutnya.',
  ];
  panel(ctx, game, lines, 'Hangar — Refit Pesawat');
}

function drawOver(ctx, game) {
  const { state } = game;
  const crashed = game.plane.crashed;
  const lines = crashed
    ? ['Pesawatmu jatuh. Penumpang selamat, tapi pesawat perlu diperbaiki.', '', `Skor: ${state.score}`, '', 'Tekan R untuk mengulang leg ini, atau ENTER kembali ke menu.']
    : [`**Pendaratan selesai — skor leg: ${state.lastLeg?.total ?? 0}`, `Ring: ${state.lastLeg?.ringScore ?? 0} · Pendaratan: ${state.lastLeg?.landingScore ?? 0}`, `Bonus bahan bakar: ${state.lastLeg?.fuelBonus ?? 0} · Bonus waktu: ${state.lastLeg?.timeBonus ?? 0}`, '', `Skor total: ${state.score}`, '', 'Tekan ENTER untuk lanjut.'];
  panel(ctx, game, lines, crashed ? 'KECELAKAAN' : 'LEG SELESAI');
}

function drawComplete(ctx, game) {
  const { state } = game;
  const lines = [
    '**Kamu menyelesaikan seluruh 7 leg Merapi Dawn Run!',
    `Skor akhir: ${state.score}  ·  Ring: ${state.ringsPassed}/24  ·  Feats: ${state.feats.size}/20`,
    '',
    'Inspektur Ratna mengangguk pelan. "Lisensimu aman. Terbang lagi besok fajar."',
    '',
    'Tekan E untuk mode Endless, atau ENTER kembali ke menu.',
  ];
  panel(ctx, game, lines, 'DAWN RUNNER');
}

/** Draw one frame. `game` carries w, h, world, plane, state, input, leg, rings, clouds, now, cameraMode. */
export function render(ctx, game) {
  const cam = cameraFor(game);
  game.cam = cam;
  // The world is the backdrop of every screen, so panels never float on black.
  drawSky(ctx, game, cam);
  drawTerrain(ctx, game, cam);
  drawRunways(ctx, game, cam);
  drawRings(ctx, game, cam);
  drawPlane(ctx, game);
  if (game.state.screen === SCREENS.PLAY || game.state.screen === SCREENS.ENDLESS) {
    drawHUD(ctx, game);
  } else if (game.state.screen === SCREENS.TITLE) {
    drawHUD(ctx, { ...game, state: { ...game.state, score: 0, legScore: 0, ringsPassed: 0 } });
    drawTitle(ctx, game);
  } else if (game.state.screen === SCREENS.BRIEFING) {
    drawBriefing(ctx, game);
  } else if (game.state.screen === SCREENS.SHOP) {
    drawShop(ctx, game);
  } else if (game.state.screen === SCREENS.OVER) {
    drawOver(ctx, game);
  } else if (game.state.screen === SCREENS.COMPLETE) {
    drawComplete(ctx, game);
  }
}
