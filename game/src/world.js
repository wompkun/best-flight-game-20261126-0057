// The world of Merapi Dawn Run: a dawn archipelago over Central/East Java.
// Deterministic: the same seed builds the same islands, airfields and rings.
import { fbm2, mulberry32 } from './random.js';
import { CONFIG } from './config.js';

export const MERAPI = { x: -2600, z: -600, peak: 2930 };
export const SEMERU = { x: 3100, z: 3300, peak: 2100 };

export const AIRFIELDS = [
  { id: 'jog', code: 'JOG', name: 'Adisutjipto', city: 'Yogyakarta', x: -3400, z: 1200, runwayHeading: 100, runwayLength: 900 },
  { id: 'soc', code: 'SOC', name: 'Adi Sumarmo', city: 'Solo', x: -1200, z: 1600, runwayHeading: 80, runwayLength: 800 },
  { id: 'srg', code: 'SRG', name: 'Ahmad Yani', city: 'Semarang', x: -600, z: -3400, runwayHeading: 130, runwayLength: 1000 },
  { id: 'mlg', code: 'MLG', name: 'Abdulrachman Saleh', city: 'Malang', x: 2400, z: 2600, runwayHeading: 60, runwayLength: 850 },
  { id: 'bwi', code: 'BWI', name: 'Blimbingsari', city: 'Banyuwangi', x: 4600, z: -800, runwayHeading: 20, runwayLength: 800 },
];

export const PASSENGERS = [
  { name: 'Mbok Sari', story: 'Penjual jamu Pasar Beringharjo, membawa kunyit untuk anaknya di Solo.' },
  { name: 'Pak Darma', story: 'Pedagang batik Laweyan, mengejar pesanan seratus kain sebelum Lebaran.' },
  { name: 'Rani', story: 'Mahasiswi Undip yang pulang ke Semarang membawa skripsi setebal bata.' },
  { name: 'Bimo', story: 'Anak nelayan Cilacap, pertama kali naik pesawat demi melihat laut dari atas.' },
  { name: 'Sinta', story: 'Petani kopi Dampit, mengantar biji arabika terbaiknya ke pameran Banyuwangi.' },
  { name: 'Agus', story: 'Peneliti gunung api, membawa seismograf cadangan untuk pos Merapi.' },
  { name: 'Dewi', story: 'Guru SD lereng Merapi, mengantar muridnya lomba membaca di Solo.' },
  { name: 'Joko', story: 'Pembuat gamelan, mengantar satu set gong perunggu ke pendopo Malang.' },
  { name: 'Putri', story: 'Pengantin baru, bulan madu ke Kawah Ijen bersama suaminya.' },
  { name: 'Slamet', story: 'Petani padi Sleman, membawa benih unggul untuk sawah saudaranya.' },
  { name: 'Laras', story: 'Jurnalis lepas, memburu foto kabut fajar di atas sawah terasering.' },
  { name: 'Ratna', story: 'Inspektur penerbangan — kritikus tersembunyi. Satu kesalahan dan lisensimu dipertaruhkan.' },
];

const LEG_DEFS = [
  { from: 'jog', to: 'soc', name: 'Surat Fajar', weather: { name: 'Kabut fajar', fog: 0.4, wind: 3, windDir: 200, rain: 0 }, passengers: ['Mbok Sari', 'Pak Darma'], cargo: 'kantong surat' },
  { from: 'soc', to: 'srg', name: 'Pulang ke Pantura', weather: { name: 'Angin lembah', fog: 0.15, wind: 9, windDir: 320, rain: 0 }, passengers: ['Rani', 'Bimo'], cargo: 'penumpang' },
  { from: 'srg', to: 'jog', name: 'Lembah Merapi', weather: { name: 'Angin lintas', fog: 0.25, wind: 12, windDir: 45, rain: 0.1 }, passengers: ['Dewi', 'Agus'], cargo: 'seismograf' },
  { from: 'jog', to: 'mlg', name: 'Jalur Kopi', weather: { name: 'Hujan sore', fog: 0.2, wind: 7, windDir: 140, rain: 0.7 }, passengers: ['Sinta', 'Joko'], cargo: 'kopi arabika' },
  { from: 'mlg', to: 'bwi', name: 'Pesisir Timur', weather: { name: 'Cerah berangin', fog: 0.05, wind: 10, windDir: 90, rain: 0 }, passengers: ['Putri', 'Slamet'], cargo: 'benih padi' },
  { from: 'bwi', to: 'srg', name: 'Badai Sore', weather: { name: 'Badai petir', fog: 0.35, wind: 15, windDir: 260, rain: 0.9 }, passengers: ['Laras'], cargo: 'film foto' },
  { from: 'srg', to: 'jog', name: 'Ujian Inspektur', weather: { name: 'Fajar jernih', fog: 0.1, wind: 4, windDir: 180, rain: 0 }, passengers: ['Ratna'], cargo: 'inspektur' },
];

const RING_COUNTS = [3, 3, 4, 4, 3, 4, 3]; // 24 rings in total

function fieldById(id) { return AIRFIELDS.find((f) => f.id === id); }

function buildLegs(world) {
  const rng = mulberry32(world.seed + 77);
  return LEG_DEFS.map((def, li) => {
    const from = fieldById(def.from);
    const to = fieldById(def.to);
    const count = RING_COUNTS[li];
    const dx = to.x - from.x; const dz = to.z - from.z;
    const len = Math.hypot(dx, dz);
    const dirX = dx / len; const dirZ = dz / len;
    const perpX = -dirZ; const perpZ = dirX;
    const rings = [];
    for (let i = 0; i < count; i++) {
      const t = (i + 1) / (count + 1);
      // Base point on the route line, then a lateral slalom offset. The offset
      // is solved per volcano so the ring stays on its leg's route while
      // clearing the cone by 2300 m: the route threads the valley, never the peak.
      const baseX = from.x + dx * t;
      const baseZ = from.z + dz * t;
      let lateral = (rng() - 0.5) * 900;
      for (const peak of [MERAPI, SEMERU]) {
        // Ring-to-peak distance squared is along² + (lateral - lat)², where
        // along/lat are the peak's route coordinates relative to this ring.
        const relX = peak.x - baseX; const relZ = peak.z - baseZ;
        const along = relX * dirX + relZ * dirZ;
        const lat = relX * perpX + relZ * perpZ;
        if (along * along >= 2300 * 2300) continue;
        const need = Math.sqrt(2300 * 2300 - along * along);
        if (Math.abs(lateral - lat) >= need) continue;
        const candA = lat + need + 150;
        const candB = lat - need - 150;
        lateral = Math.abs(candA - lateral) <= Math.abs(candB - lateral) ? candA : candB;
      }
      lateral = Math.max(-3000, Math.min(3000, lateral));
      const x = baseX + perpX * lateral;
      const z = baseZ + perpZ * lateral;
      const ground = terrainHeight(world, x, z);
      const alt = Math.max(ground + 130, 180 + rng() * 260);
      rings.push({ x, z, alt, radius: CONFIG.ringRadius, dirX, dirZ, index: i });
    }
    return {
      index: li,
      name: def.name,
      from, to,
      weather: def.weather,
      cargo: def.cargo,
      passengers: def.passengers.map((n) => ({
        ...PASSENGERS.find((p) => p.name === n),
        role: n === 'Ratna' ? 'inspector' : 'passenger',
      })),
      rings,
    };
  });
}

export const UPGRADES = [
  { id: 'engine', name: 'Mesin Turbo', cost: 400, desc: '+12% daya dorong, tanjakan lebih ringan' },
  { id: 'wings', name: 'Sayap Panjang', cost: 350, desc: 'Stall turun 4 m/s, belok lebih tenang' },
  { id: 'tank', name: 'Tangki Ekstra', cost: 300, desc: '+40 bahan bakar per leg' },
  { id: 'instruments', name: 'Instrumen Presisi', cost: 250, desc: '+10% skor ring, kompas lebih stabil' },
];

export const FEATS = [
  { id: 'first-ring', name: 'Ring Pertama', desc: 'Lewati ring pertamamu' },
  { id: 'perfect-ring', name: 'Tengah Sempurna', desc: 'Skor ring 100 di satu ring' },
  { id: 'leg-1', name: 'Surat Terkirim', desc: 'Selesaikan Leg 1' },
  { id: 'leg-3', name: 'Penakluk Merapi', desc: 'Selesaikan Leg 3 melewati lembah Merapi' },
  { id: 'leg-7', name: 'Lulus Inspeksi', desc: 'Selesaikan Leg 7 dengan Inspektur Ratna' },
  { id: 'campaign', name: 'Dawn Runner', desc: 'Selesaikan seluruh 7 leg' },
  { id: 'no-crash', name: 'Sayap Utuh', desc: 'Selesaikan satu leg tanpa kerusakan' },
  { id: 'fuel-saver', name: 'Irit Bahan Bakar', desc: 'Mendarat dengan bahan bakar di atas 40%' },
  { id: 'smooth', name: 'Pendaratan Sutra', desc: 'Skor pendaratan di atas 90' },
  { id: 'speedster', name: 'Angin Fajar', desc: 'Selesaikan satu leg di bawah 3 menit' },
  { id: 'storm', name: 'Penembus Badai', desc: 'Selesaikan Leg 6 di tengah badai' },
  { id: 'low-flyer', name: 'Penyisir Sawah', desc: 'Terbang di bawah 120 m selama 10 detik' },
  { id: 'volcano', name: 'Di Atas Kawah', desc: 'Terbang di atas puncak Merapi' },
  { id: 'night-owl', name: 'Pemburu Fajar', desc: 'Terbang melewati 5 ring sebelum matahari naik' },
  { id: 'collector', name: 'Kolektor Ring', desc: 'Lewati 20 ring dalam satu kampanye' },
  { id: 'upgrader', name: 'Montir Langit', desc: 'Beli keempat upgrade' },
  { id: 'endless-10', name: 'Tanpa Henti', desc: '10 ring di mode Endless' },
  { id: 'endless-25', name: 'Legenda Langit', desc: '25 ring di mode Endless' },
  { id: 'all-passengers', name: 'Sahabat Langit', desc: 'Antar ke-12 penumpang' },
  { id: 'ace', name: 'Ace Nusantara', desc: 'Skor total kampanye di atas 6000' },
];

/** Raw island height before airfield flattening. */
function rawHeight(world, x, z) {
  const nx = x / 6200; const nz = z / 6200;
  const d = Math.sqrt(nx * nx + nz * nz);
  const island = Math.max(0, 1.18 - d);
  const mask = island * island * (3 - 2 * island); // smoothstep-ish falloff
  const hills = fbm2(x / 1700 + 13, z / 1700 + 7, world.seed, 4);
  let h = (hills * 520 - 70) * mask - 60 * (1 - mask);
  const dm = Math.hypot(x - MERAPI.x, z - MERAPI.z);
  h += MERAPI.peak * Math.exp(-(dm * dm) / (2 * 900 * 900));
  const ds = Math.hypot(x - SEMERU.x, z - SEMERU.z);
  h += SEMERU.peak * Math.exp(-(ds * ds) / (2 * 800 * 800));
  return h;
}

export function createWorld(seed = CONFIG.seed) {
  const world = { seed, merapi: MERAPI, semeru: SEMERU };
  // Airfield ground level: raw height at the centre, clamped to a sane strip.
  for (const f of AIRFIELDS) {
    f.alt = Math.max(40, Math.min(420, rawHeight(world, f.x, f.z)));
  }
  world.legs = buildLegs(world);
  return world;
}

const DEFAULT_WORLD = createWorld(CONFIG.seed);
export const LEGS = DEFAULT_WORLD.legs;

/** Terrain height in metres, with runway strips flattened to their field level. */
export function terrainHeight(world, x, z) {
  let h = rawHeight(world, x, z);
  for (const f of AIRFIELDS) {
    // Distance to the runway centreline segment; the strip itself is flat.
    const headingRad = (f.runwayHeading * Math.PI) / 180;
    const dx = Math.sin(headingRad); const dz = -Math.cos(headingRad);
    const rx = x - f.x; const rz = z - f.z;
    const along = Math.max(-f.runwayLength / 2, Math.min(f.runwayLength / 2, rx * dx + rz * dz));
    const cx = f.x + dx * along; const cz = f.z + dz * along;
    const d = Math.hypot(x - cx, z - cz);
    let w = 0;
    if (d < 120) w = 1;
    else if (d < 520) { const t = 1 - (d - 120) / 400; w = t * t * (3 - 2 * t); }
    if (w > 0) h = h * (1 - w) + f.alt * w;
  }
  return h;
}

/** Terrain kind at a point, for colouring: sea/beach/terraces/forest/volcano/town. */
export function terrainColor(world, x, z) {
  const h = terrainHeight(world, x, z);
  if (h < 0) return 'sea';
  if (h < 12) return 'beach';
  for (const f of AIRFIELDS) {
    if (Math.hypot(x - f.x, z - f.z) < 300) return 'town';
  }
  const dm = Math.hypot(x - MERAPI.x, z - MERAPI.z);
  const ds = Math.hypot(x - SEMERU.x, z - SEMERU.z);
  if ((dm < 1500 && h > 900) || (ds < 1200 && h > 800)) return 'volcano';
  if (h > 700) return 'forest';
  if (h > 55 && h < 620) {
    // Rice paddies in organic patches (smooth noise), never altitude bands:
    // bands flip every 55 m of height and read as a checkerboard on slopes.
    const n = fbm2(x / 420 + 11, z / 420 + 5, world.seed + 31, 3);
    return n > 0.48 ? 'terraces' : 'forest';
  }
  return 'forest';
}

/** The airfield whose runway strip contains (x, z), or null. */
export function fieldAt(world, x, z) {
  for (const f of AIRFIELDS) {
    const headingRad = (f.runwayHeading * Math.PI) / 180;
    const dx = x - f.x; const dz = z - f.z;
    // Heading 0 = north (-z), 90 = east (+x): runway dir is (sin, -cos).
    const along = dx * Math.sin(headingRad) - dz * Math.cos(headingRad);
    const across = dx * Math.cos(headingRad) + dz * Math.sin(headingRad);
    if (Math.abs(along) < f.runwayLength / 2 + 60 && Math.abs(across) < 55) return f;
  }
  return null;
}

/**
 * Distance from the segment prev->curr to a ring's centre at the moment it
 * crosses the ring's plane; null when the segment never crosses the plane.
 * The ring faces along its leg direction (dirX, dirZ) in the horizontal plane.
 */
export function ringPassDistance(prev, curr, ring) {
  const d0 = (prev.x - ring.x) * ring.dirX + (prev.z - ring.z) * ring.dirZ;
  const d1 = (curr.x - ring.x) * ring.dirX + (curr.z - ring.z) * ring.dirZ;
  if (d0 === 0 && d1 === 0) return null;
  if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0) || d0 === 0 || d1 === 0) {
    const t = Math.abs(d1 - d0) < 1e-9 ? 0 : d0 / (d0 - d1);
    const cx = prev.x + (curr.x - prev.x) * t;
    const cz = prev.z + (curr.z - prev.z) * t;
    const ca = prev.alt + (curr.alt - prev.alt) * t;
    return Math.hypot(cx - ring.x, cz - ring.z, ca - ring.alt);
  }
  return null;
}
