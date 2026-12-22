'use strict';
/* ============================================================
   NEON AEGIS — Chainlink Tower Defense
   Pure Canvas 2D + DOM HUD. No external assets, no network.
   ============================================================ */
const W = 1440, H = 810;
const GX = 24, GY = 84, CELL = 66, COLS = 16, ROWS = 10;
const FIELD_R = GX + COLS * CELL, FIELD_B = GY + ROWS * CELL;
const SPAWN = { c: 0, r: 4 }, CORE = { c: 15, r: 5 };

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = id => document.getElementById(id);

/* ---------------- definitions ---------------- */
const TOWERS = {
  pulse:  { name: 'Pulse Turret', cost: 50,  range: 2.6, dmg: 9,  rate: 3.4,  color: '#4dd8ff', key: '1', desc: 'Rapid bolts. Cheap, cheerful, everywhere.' },
  rail:   { name: 'Rail Lance',   cost: 110, range: 4.3, dmg: 60, rate: 0.55, color: '#c792ff', key: '2', desc: 'Slow beam that pierces a whole line.' },
  frost:  { name: 'Frost Spire',  cost: 80,  range: 2.4, dmg: 5,  rate: 0, slow: 0.30, color: '#8ff4ff', key: '3', desc: 'Aura: −30% enemy speed, light damage.' },
  arc:    { name: 'Arc Node',     cost: 120, range: 2.8, dmg: 17, rate: 1.05, chains: 3, color: '#ffe066', key: '4', desc: 'Lightning jumps between clustered foes.' },
  mortar: { name: 'Mortar Pod',   cost: 150, range: 3.9, dmg: 36, rate: 0.5, splash: 1.15, color: '#ff9f68', key: '5', desc: 'Lobbed shells, heavy splash. Blind up close.' }
};
const TORDER = ['pulse', 'rail', 'frost', 'arc', 'mortar'];
const LV_DMG = [1, 1.6, 2.5], LV_RNG = [1, 1.08, 1.16], LV_RATE = [1, 1.12, 1.25];

const ENEMIES = {
  drifter: { hp: 26,   spd: 56,  bounty: 6,   r: 15, dmg: 1,  armor: 0, color: '#ff5d7a', score: 10, label: 'Drifters' },
  speeder: { hp: 16,   spd: 104, bounty: 7,   r: 12, dmg: 1,  armor: 0, color: '#ffb84d', score: 12, label: 'Speeders' },
  bulwark: { hp: 135,  spd: 33,  bounty: 14,  r: 19, dmg: 2,  armor: 3, color: '#b06bff', score: 20, label: 'Bulwarks' },
  splitter:{ hp: 46,   spd: 52,  bounty: 8,   r: 16, dmg: 1,  armor: 0, color: '#5dff9d', score: 14, label: 'Splitters' },
  mite:    { hp: 9,    spd: 86,  bounty: 2,   r: 9,  dmg: 1,  armor: 0, color: '#a7ffcb', score: 4,  label: 'Mites' },
  weaver:  { hp: 36,   spd: 62,  bounty: 10,  r: 13, dmg: 1,  armor: 0, color: '#4dc3ff', score: 16, label: 'Weavers' },
  boss:    { hp: 1900, spd: 26,  bounty: 300, r: 30, dmg: 10, armor: 2, color: '#ff3860', score: 500, label: 'DREADNOUGHT' }
};

const DRAFTS = [
  { id: 'dmg',      name: 'Overcharge Coils', max: 5, desc: '+12% damage on every tower.', apply: g => g.mods.dmg *= 1.12 },
  { id: 'rate',     name: 'Rapid Cycler',     max: 5, desc: '+10% fire rate on every tower.', apply: g => g.mods.rate *= 1.10 },
  { id: 'range',    name: 'Long Lens Array',  max: 4, desc: '+8% range on every tower.', apply: g => g.mods.range *= 1.08 },
  { id: 'chain',    name: 'Arc Splitter',     max: 3, desc: 'Arc Nodes chain to +1 target.', apply: g => g.mods.chain += 1 },
  { id: 'frost',    name: 'Deep Freeze',      max: 3, desc: 'Frost Spires slow 8% harder.', apply: g => g.mods.frost += 0.08 },
  { id: 'greed',    name: 'Bounty Matrix',    max: 4, desc: '+12% gold from every kill.', apply: g => g.mods.greed *= 1.12 },
  { id: 'link',     name: 'Resonance Amp',    max: 3, desc: 'Chain-Link bonus grows: +6% fire rate per link.', apply: g => g.mods.linkBonus += 0.06 },
  { id: 'splash',   name: 'Wide Warheads',    max: 2, desc: 'Mortar splash radius +30%.', apply: g => g.mods.splash *= 1.3 },
  { id: 'interest', name: 'Compound Core',    max: 3, desc: 'Interest +1% per wave, cap +15 gold.', apply: g => { g.mods.interestRate += 0.01; g.mods.interestCap += 15; } },
  { id: 'plating',  name: 'Core Plating',     max: 99, desc: 'Restore 3 core integrity now (max 30).', apply: g => g.lives = Math.min(30, g.lives + 3) },
  { id: 'fund',     name: 'Emergency Fund',   max: 99, desc: '+80 gold, right now.', apply: g => g.gold += 80 },
  { id: 'crit',     name: 'Weakpoint Optics', max: 3, desc: 'Every tower gains +8% chance to crit for 2.5× damage.', apply: g => g.mods.crit += 0.08 },
  { id: 'frostbite',name: 'Shatter Protocol', max: 3, desc: 'Slowed enemies take +12% damage from all sources.', apply: g => g.mods.frostbite += 0.12 }
];

/* ---------------- state ---------------- */
let G = null;
function freshState() {
  return {
    phase: 'menu',           // menu | build | combat | draft | over
    paused: false, won: false, endless: false,
    gold: 220, lives: 20, wave: 0, score: 0,
    kills: 0, earned: 0, built: 0, leaks: 0,
    towers: [], enemies: [], projs: [], beams: [], parts: [], texts: [],
    spawnQueue: [], spawnT: 0, spawnInterval: 0.8,
    placing: null, selected: null, hover: null,
    speed: 1, time: 0, shake: 0, coreFlash: 0, hitStop: 0, leakFlash: 0, lastBonus: 0, lastInterest: 0,
    mods: { dmg: 1, rate: 1, range: 1, chain: 0, frost: 0, greed: 1, linkBonus: 0.10, splash: 1, interestRate: 0.02, interestCap: 25, crit: 0, frostbite: 0 },
    draftStacks: {}, msgT: 0
  };
}
G = freshState();

let best = 0;
try { best = parseInt(localStorage.getItem('neonAegisBest') || '0', 10) || 0; } catch (e) { best = 0; }
function saveBest() { try { localStorage.setItem('neonAegisBest', String(best)); } catch (e) {} }

/* ---------------- helpers ---------------- */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const dist2 = (x1, y1, x2, y2) => { const dx = x2 - x1, dy = y2 - y1; return dx * dx + dy * dy; };
const cellCX = c => GX + c * CELL + CELL / 2;
const cellCY = r => GY + r * CELL + CELL / 2;
const cellAt = (x, y) => {
  const c = Math.floor((x - GX) / CELL), r = Math.floor((y - GY) / CELL);
  return (c >= 0 && c < COLS && r >= 0 && r < ROWS) ? { c, r } : null;
};
const idx = (c, r) => r * COLS + c;
function towerAt(c, r) { return G.towers.find(t => t.c === c && t.r === r) || null; }

/* distance-to-core field (BFS over cells not blocked by towers) */
let distField = new Int32Array(COLS * ROWS).fill(-1);
function computeDist(blockedExtra) {
  distField.fill(-1);
  const blocked = new Set(G.towers.map(t => idx(t.c, t.r)));
  if (blockedExtra) blocked.add(blockedExtra);
  const q = [idx(CORE.c, CORE.r)];
  distField[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const cur = q[h], c = cur % COLS, r = (cur / COLS) | 0, d = distField[cur] + 1;
    const nb = [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]];
    for (const [nc, nr] of nb) {
      if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
      const ni = idx(nc, nr);
      if (distField[ni] !== -1 || blocked.has(ni)) continue;
      distField[ni] = d; q.push(ni);
    }
  }
  return distField[idx(SPAWN.c, SPAWN.r)] !== -1;
}
function currentPath() {
  /* walk the distance field from spawn to core for the preview line */
  const pts = [];
  let c = SPAWN.c, r = SPAWN.r, guard = 0;
  pts.push([cellCX(c), cellCY(r)]);
  while (!(c === CORE.c && r === CORE.r) && guard++ < 400) {
    const d = distField[idx(c, r)];
    let bestN = null, bestD = Infinity;
    for (const [nc, nr] of [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]]) {
      if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
      const nd = distField[idx(nc, nr)];
      if (nd !== -1 && nd < bestD) { bestD = nd; bestN = [nc, nr]; }
    }
    if (!bestN || bestD >= d && d !== -1 && !(c === SPAWN.c && r === SPAWN.r)) break;
    if (!bestN) break;
    c = bestN[0]; r = bestN[1];
    pts.push([cellCX(c), cellCY(r)]);
  }
  return pts;
}

/* ---------------- glow sprites & background ---------------- */
const glowCache = {};
function glowSprite(color) {
  if (glowCache[color]) return glowCache[color];
  const s = document.createElement('canvas'); s.width = s.height = 96;
  const g = s.getContext('2d');
  const gr = g.createRadialGradient(48, 48, 2, 48, 48, 48);
  gr.addColorStop(0, color); gr.addColorStop(0.35, color + 'aa'); gr.addColorStop(1, color + '00');
  g.fillStyle = gr; g.fillRect(0, 0, 96, 96);
  glowCache[color] = s; return s;
}
let bgCanvas = null;
function makeBackground() {
  bgCanvas = document.createElement('canvas'); bgCanvas.width = W; bgCanvas.height = H;
  const g = bgCanvas.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#060b1d'); grad.addColorStop(0.55, '#04060f'); grad.addColorStop(1, '#02030a');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  const neb = [['#274b8f', 300, 180, 340], ['#3b2a7a', 1150, 640, 380], ['#0f5f6e', 760, 120, 260], ['#5a2150', 180, 700, 300]];
  for (const [col, x, y, r] of neb) {
    const rg = g.createRadialGradient(x, y, 10, x, y, r);
    rg.addColorStop(0, col + '55'); rg.addColorStop(1, col + '00');
    g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 170; i++) {
    const x = Math.random() * W, y = Math.random() * H, r = Math.random() * 1.5 + 0.3;
    g.fillStyle = 'rgba(200,225,255,' + (0.12 + Math.random() * 0.5).toFixed(2) + ')';
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  /* field frame */
  g.strokeStyle = 'rgba(96,180,255,0.35)'; g.lineWidth = 2;
  g.strokeRect(GX - 3, GY - 3, COLS * CELL + 6, ROWS * CELL + 6);
  g.strokeStyle = 'rgba(96,180,255,0.07)'; g.lineWidth = 1;
  for (let c = 0; c <= COLS; c++) { g.beginPath(); g.moveTo(GX + c * CELL, GY); g.lineTo(GX + c * CELL, FIELD_B); g.stroke(); }
  for (let r = 0; r <= ROWS; r++) { g.beginPath(); g.moveTo(GX, GY + r * CELL); g.lineTo(FIELD_R, GY + r * CELL); g.stroke(); }
}
makeBackground();

/* ---------------- waves ---------------- */
function waveComp(w) {
  const list = [];
  const add = (t, n) => { for (let i = 0; i < n; i++) list.push(t); };
  add('drifter', 6 + w * 2 + Math.max(0, w - 14));
  if (w >= 3) add('speeder', 2 + Math.floor(w * 0.8) + Math.max(0, w - 11));
  if (w >= 5) add('bulwark', Math.floor((w - 3) * 0.7));
  if (w >= 6) add('splitter', Math.floor((w - 4) * 0.8));
  if (w >= 8) add('weaver', Math.floor((w - 6) * 0.7) + Math.max(0, Math.floor((w - 13) / 2)));
  /* interleave so types arrive mixed, tough units spread out */
  const out = [];
  const pools = {};
  for (const t of list) (pools[t] = pools[t] || []).push(t);
  const keys = Object.keys(pools);
  let more = true;
  while (more) {
    more = false;
    for (const k of keys) { if (pools[k].length) { out.push(pools[k].shift()); more = true; } }
  }
  if (w % 10 === 0) out.push('boss');
  return out;
}
function waveHpMul(w) {
  /* gentle through wave 10 (first impression), steeper after so late waves keep pressure */
  return Math.pow(1.20, w - 1) * Math.pow(1.085, Math.max(0, w - 10)) * (w > 20 ? Math.pow(1.07, w - 20) : 1);
}

function startWave() {
  if (G.phase !== 'build') return;
  G.wave++;
  G.spawnQueue = waveComp(G.wave);
  G.spawnInterval = Math.max(0.22, 0.88 - G.wave * 0.033);
  G.spawnT = 0.4;
  G.phase = 'combat';
  if (G.wave % 10 === 0) showBanner('⚠ DREADNOUGHT — WAVE ' + G.wave, 'boss');
  else showBanner('WAVE ' + G.wave);
  AudioSys.SFX.wave();
  refreshHUD();
}
function spawnEnemy(type) {
  const def = ENEMIES[type];
  /* boss scales a touch slower than the swarm so it stays a climax, not a wall */
  const mul = type === 'boss' ? Math.pow(waveHpMul(G.wave), 0.9) : waveHpMul(G.wave);
  const e = {
    type, def, x: cellCX(SPAWN.c) - 30, y: cellCY(SPAWN.r),
    hp: def.hp * mul, maxHp: def.hp * mul,
    spd: def.spd * (0.92 + Math.random() * 0.16) * (1 + Math.max(0, G.wave - 8) * (type === 'boss' ? 0.003 : 0.007)),
    bounty: Math.round(def.bounty * (1 + G.wave * 0.006)),
    armor: def.armor + (type === 'bulwark' ? Math.floor(G.wave / 7) : type === 'boss' ? Math.floor(G.wave / 10) : 0),
    progress: 0, flash: 0, frostSlow: 0, dead: false,
    ox: (Math.random() * 26 - 13), oy: (Math.random() * 26 - 13),
    weaveT: Math.random() * 2, spawnT: 0, angle: 0
  };
  G.enemies.push(e);
  burst(e.x, e.y, '#ff5d7a', 6, 90, 0.3, 2);
}
function damageEnemy(e, raw, silent) {
  if (e.dead) return;
  let d = raw;
  if (G.mods.frostbite > 0 && e.frostSlow > 0) d *= 1 + G.mods.frostbite;
  if (G.mods.crit > 0 && Math.random() < G.mods.crit) {
    d *= 2.5;
    addText(e.x, e.y - 22, 'CRIT', '#ffe066', 17); if (AudioSys.SFX.crit) AudioSys.SFX.crit();
    burst(e.x, e.y, '#ffe066', 6, 150, 0.3, 2);
  }
  const armor = e.armor !== undefined ? e.armor : e.def.armor;
  if (armor > 0) d = Math.max(1, d - armor);
  e.hp -= d; e.flash = 0.09;
  if (!silent && Math.random() < 0.3) AudioSys.SFX.hit();
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  e.dead = true; G.kills++;
  const gain = Math.round(e.bounty * G.mods.greed);
  G.gold += gain; G.earned += gain; G.score += e.def.score;
  addText(e.x, e.y - 14, '+' + gain, '#ffd76a');
  burst(e.x, e.y, e.def.color, e.type === 'boss' ? 60 : 14, e.type === 'boss' ? 320 : 190, 0.55, 2.6);
  ringFx(e.x, e.y, e.def.color, e.def.r + 16);
  AudioSys.SFX.boom(e.type === 'boss' || e.type === 'bulwark');
  if (e.type === 'splitter') {
    for (let i = 0; i < 2; i++) {
      const m = ENEMIES.mite;
      G.enemies.push({
        type: 'mite', def: m, x: e.x + (i ? 12 : -12), y: e.y + (i ? -8 : 8),
        hp: m.hp * waveHpMul(G.wave), maxHp: m.hp * waveHpMul(G.wave),
        spd: m.spd, bounty: m.bounty, progress: e.progress, flash: 0, frostSlow: 0,
        dead: false, ox: e.ox, oy: e.oy, weaveT: 0, spawnT: 0, angle: 0
      });
    }
  }
  if (e.type === 'boss') { G.shake = Math.max(G.shake, 10); G.hitStop = 0.14; addText(e.x, e.y - 40, 'DREADNOUGHT DOWN', '#ffd7de', 19); }
}
function leakEnemy(e) {
  e.dead = true; G.leaks++;
  G.lives -= e.def.dmg; G.shake = Math.max(G.shake, 7); G.coreFlash = 0.6; G.leakFlash = 1;
  addText(cellCX(CORE.c), cellCY(CORE.r) - 30, '−' + e.def.dmg + ' CORE', '#ff7d9c', 16);
  ringFx(cellCX(CORE.c), cellCY(CORE.r), '#ff3860', 60);
  AudioSys.SFX.leak();
  refreshHUD();
  if (G.lives <= 0) { G.lives = 0; gameOver(); }
}

/* ---------------- towers ---------------- */
function towerStats(t) {
  const d = t.def, lv = t.level - 1;
  return {
    dmg: d.dmg * LV_DMG[lv] * G.mods.dmg,
    range: d.range * CELL * LV_RNG[lv] * G.mods.range,
    rate: d.rate * LV_RATE[lv] * G.mods.rate * (1 + G.mods.linkBonus * Math.min(3, t.links)),
    slow: d.slow ? Math.min(0.75, d.slow + G.mods.frost + lv * 0.04) : 0,
    chains: d.chains ? d.chains + G.mods.chain + (t.links >= 2 ? 1 : 0) : 0,
    splash: d.splash ? d.splash * CELL * G.mods.splash * (1 + lv * 0.15) : 0
  };
}
function recountLinks() {
  for (const t of G.towers) {
    let n = 0;
    for (const o of G.towers) {
      if (o === t) continue;
      if (Math.max(Math.abs(o.c - t.c), Math.abs(o.r - t.r)) <= 2) n++;
    }
    t.links = n;
  }
}
function canPlace(c, r) {
  if (c === SPAWN.c && r === SPAWN.r) return 'Portal cell';
  if (c === CORE.c && r === CORE.r) return 'Core cell';
  if (towerAt(c, r)) return 'Occupied';
  for (const e of G.enemies) {
    const ec = cellAt(e.x, e.y);
    if (ec && ec.c === c && ec.r === r) return 'Hostile in the way';
  }
  if (!computeDist(idx(c, r))) { computeDist(); return 'The path can never be sealed'; }
  computeDist();
  return null;
}
function placeTower(type, c, r) {
  const def = TOWERS[type];
  const err = canPlace(c, r);
  if (err) { setMsg(err); AudioSys.SFX.error(); return false; }
  if (G.gold < def.cost) { setMsg('Not enough gold'); AudioSys.SFX.error(); return false; }
  G.gold -= def.cost; G.built++;
  const t = { type, def, c, r, x: cellCX(c), y: cellCY(r), level: 1, cd: 0.2, angle: -Math.PI / 2, invested: def.cost, links: 0, fireAnim: 0 };
  G.towers.push(t);
  computeDist(); recountLinks();
  burst(t.x, t.y, def.color, 12, 130, 0.4, 2.2);
  AudioSys.SFX.place();
  refreshHUD();
  return true;
}
function upgradeCost(t) { return t.level >= 3 ? null : Math.round(t.def.cost * (t.level === 1 ? 0.95 : 1.55)); }
function upgradeTower(t) {
  const cost = upgradeCost(t);
  if (cost === null || G.gold < cost) { AudioSys.SFX.error(); return; }
  G.gold -= cost; t.invested += cost; t.level++;
  burst(t.x, t.y, '#ffffff', 18, 170, 0.5, 2.4); ringFx(t.x, t.y, t.def.color, 44);
  AudioSys.SFX.upgrade(); showInfo(); refreshHUD();
}
function sellTower(t) {
  const refund = Math.round(t.invested * 0.7);
  G.gold += refund;
  G.towers = G.towers.filter(o => o !== t);
  if (G.selected === t) G.selected = null;
  computeDist(); recountLinks();
  addText(t.x, t.y - 16, '+' + refund, '#ffd76a');
  AudioSys.SFX.sell(); showInfo(); refreshHUD();
}

/* ---------------- combat update ---------------- */
function updateEnemies(dt) {
  const coreX = cellCX(CORE.c), coreY = cellCY(CORE.r);
  for (const e of G.enemies) {
    if (e.dead) continue;
    e.flash = Math.max(0, e.flash - dt);
    const slowF = 1 - (e.frostSlow || 0);
    let spd = e.spd * slowF;
    if (e.type === 'weaver') {
      e.weaveT += dt;
      if ((e.weaveT % 2.4) < 0.6) spd *= 1.85;
    }
    if (e.type === 'boss') {
      e.spawnT += dt;
      if (e.spawnT > 3 && G.enemies.length < 150) {
        e.spawnT = 0;
        const m = ENEMIES.mite;
        G.enemies.push({ type: 'mite', def: m, x: e.x, y: e.y, hp: m.hp * waveHpMul(G.wave), maxHp: m.hp * waveHpMul(G.wave), spd: m.spd, bounty: m.bounty, progress: e.progress, flash: 0, frostSlow: 0, dead: false, ox: (Math.random() * 26 - 13), oy: (Math.random() * 26 - 13), weaveT: 0, spawnT: 0, angle: 0 });
      }
    }
    const cell = cellAt(e.x, e.y) || { c: clamp(Math.round((e.x - GX) / CELL - 0.5), 0, COLS - 1), r: clamp(Math.round((e.y - GY) / CELL - 0.5), 0, ROWS - 1) };
    const d = distField[idx(cell.c, cell.r)];
    let tx, ty;
    if (d === 0) { tx = coreX; ty = coreY; }
    else {
      let bn = null, bd = Infinity;
      for (const [nc, nr] of [[cell.c + 1, cell.r], [cell.c - 1, cell.r], [cell.c, cell.r + 1], [cell.c, cell.r - 1]]) {
        if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
        const nd = distField[idx(nc, nr)];
        if (nd !== -1 && nd < bd) { bd = nd; bn = [nc, nr]; }
      }
      if (bn) { tx = cellCX(bn[0]) + e.ox; ty = cellCY(bn[1]) + e.oy; }
      else { tx = coreX; ty = coreY; }
    }
    const dx = tx - e.x, dy = ty - e.y, len = Math.hypot(dx, dy) || 1;
    const step = Math.min(len, spd * dt);
    e.x += dx / len * step; e.y += dy / len * step;
    e.progress += step; e.angle = Math.atan2(dy, dx);
    if (Math.hypot(e.x - coreX, e.y - coreY) < 16) leakEnemy(e);
  }
  /* gentle separation */
  const list = G.enemies;
  for (let i = 0; i < list.length; i++) {
    const a = list[i]; if (a.dead) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j]; if (b.dead) continue;
      const dx = b.x - a.x, dy = b.y - a.y, rr = (a.def.r + b.def.r) * 0.72;
      const d2 = dx * dx + dy * dy;
      if (d2 > 0.01 && d2 < rr * rr) {
        const d = Math.sqrt(d2), push = (rr - d) * 0.5, ux = dx / d, uy = dy / d;
        a.x -= ux * push * 0.5; a.y -= uy * push * 0.5;
        b.x += ux * push * 0.5; b.y += uy * push * 0.5;
      }
    }
  }
  G.enemies = G.enemies.filter(e => !e.dead);
}
function pickTarget(t, range, minRange) {
  let bestT = null, bestP = -1;
  const min2 = minRange ? minRange * minRange : 0;
  for (const e of G.enemies) {
    if (e.dead) continue;
    const d2 = dist2(t.x, t.y, e.x, e.y);
    if (d2 <= range * range && d2 >= min2 && e.progress > bestP) { bestP = e.progress; bestT = e; }
  }
  return bestT;
}
function updateTowers(dt) {
  /* frost auras first */
  for (const e of G.enemies) e.frostSlow = 0;
  for (const t of G.towers) {
    if (t.type !== 'frost') continue;
    const st = towerStats(t);
    for (const e of G.enemies) {
      if (e.dead) continue;
      if (dist2(t.x, t.y, e.x, e.y) <= st.range * st.range) {
        e.frostSlow = Math.max(e.frostSlow, st.slow);
        /* chill aura: steady dps, bypasses flat armor (it is not a projectile hit) */
        e.hp -= st.dmg * dt * 4; e.flash = Math.max(e.flash, 0.03);
        if (e.hp <= 0) killEnemy(e);
      }
    }
    t.fireAnim = Math.max(0, t.fireAnim - dt);
  }
  for (const t of G.towers) {
    if (t.type === 'frost') continue;
    const st = towerStats(t);
    t.cd -= dt; t.fireAnim = Math.max(0, t.fireAnim - dt);
    const tgt = pickTarget(t, st.range, t.type === 'mortar' ? 1.2 * CELL : 0);
    if (tgt) t.angle = Math.atan2(tgt.y - t.y, tgt.x - t.x);
    if (t.cd > 0 || !tgt) continue;
    t.cd = 1 / st.rate; t.cdMax = t.cd; t.fireAnim = 0.12;
    fireTower(t, st, tgt);
  }
}
function fireTower(t, st, tgt) {
  if (t.type === 'pulse') {
    G.projs.push({ kind: 'bolt', x: t.x, y: t.y, target: tgt, speed: 640, dmg: st.dmg, color: t.def.color });
    AudioSys.SFX.shoot('pulse');
  } else if (t.type === 'rail') {
    const ang = Math.atan2(tgt.y - t.y, tgt.x - t.x);
    const x2 = t.x + Math.cos(ang) * st.range, y2 = t.y + Math.sin(ang) * st.range;
    for (const e of G.enemies) {
      if (e.dead) continue;
      const tt = clamp(((e.x - t.x) * (x2 - t.x) + (e.y - t.y) * (y2 - t.y)) / (st.range * st.range), 0, 1);
      const px = t.x + (x2 - t.x) * tt, py = t.y + (y2 - t.y) * tt;
      if (Math.hypot(e.x - px, e.y - py) < 17 + e.def.r * 0.4) damageEnemy(e, st.dmg);
    }
    G.beams.push({ pts: [[t.x, t.y], [x2, y2]], t: 0, ttl: 0.13, color: t.def.color, width: 5 });
    burst(tgt.x, tgt.y, t.def.color, 5, 130, 0.25, 2);
    AudioSys.SFX.shoot('rail');
  } else if (t.type === 'arc') {
    let cur = tgt, hitSet = new Set(), dmg = st.dmg, pts = [[t.x, t.y]];
    for (let j = 0; j < st.chains && cur; j++) {
      hitSet.add(cur); pts.push([cur.x, cur.y]);
      damageEnemy(cur, dmg); dmg *= 0.78;
      let next = null, nd = (1.7 * CELL) * (1.7 * CELL);
      for (const e of G.enemies) {
        if (e.dead || hitSet.has(e)) continue;
        const dd = dist2(cur.x, cur.y, e.x, e.y);
        if (dd < nd) { nd = dd; next = e; }
      }
      cur = next;
    }
    G.beams.push({ pts, t: 0, ttl: 0.14, color: t.def.color, width: 3, jag: true });
    AudioSys.SFX.shoot('arc');
  } else if (t.type === 'mortar') {
    const d = Math.hypot(tgt.x - t.x, tgt.y - t.y);
    G.projs.push({ kind: 'shell', sx: t.x, sy: t.y, x: t.x, y: t.y, tx: tgt.x, ty: tgt.y, t: 0, T: Math.max(0.35, d / 540), dmg: st.dmg, splash: st.splash, color: t.def.color });
    AudioSys.SFX.shoot('mortar');
  }
}
function updateProjs(dt) {
  for (const p of G.projs) {
    if (p.kind === 'bolt') {
      const e = p.target;
      if (!e || e.dead) { p.done = true; continue; }
      const dx = e.x - p.x, dy = e.y - p.y, len = Math.hypot(dx, dy) || 1;
      const step = p.speed * dt;
      if (len <= step + e.def.r * 0.5) { damageEnemy(e, p.dmg); burst(e.x, e.y, p.color, 3, 90, 0.2, 1.6); p.done = true; }
      else { p.x += dx / len * step; p.y += dy / len * step; }
    } else if (p.kind === 'shell') {
      p.t += dt;
      const k = Math.min(1, p.t / p.T);
      p.x = p.sx + (p.tx - p.sx) * k; p.y = p.sy + (p.ty - p.sy) * k;
      p.z = Math.sin(k * Math.PI) * 46;
      if (k >= 1) {
        p.done = true;
        for (const e of G.enemies) {
          if (e.dead) continue;
          if (dist2(p.tx, p.ty, e.x, e.y) <= p.splash * p.splash) damageEnemy(e, p.dmg);
        }
        burst(p.tx, p.ty, p.color, 20, 240, 0.5, 2.6);
        ringFx(p.tx, p.ty, p.color, p.splash);
        AudioSys.SFX.boom(false);
      }
    }
  }
  G.projs = G.projs.filter(p => !p.done);
}
function burst(x, y, color, n, spd, life, size) {
  for (let i = 0; i < n && G.parts.length < 420; i++) {
    const a = Math.random() * Math.PI * 2, s = spd * (0.3 + Math.random() * 0.7);
    G.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, ttl: life * (0.6 + Math.random() * 0.7), color, size: size * (0.6 + Math.random() * 0.8), ring: false });
  }
}
function ringFx(x, y, color, r) { G.parts.push({ x, y, vx: 0, vy: 0, t: 0, ttl: 0.35, color, size: r, ring: true }); }
function addText(x, y, str, color, size) { G.texts.push({ x, y, str, color, t: 0, size: size || 13 }); if (G.texts.length > 24) G.texts.shift(); }
function updateFx(dt) {
  for (const p of G.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; }
  G.parts = G.parts.filter(p => p.t < p.ttl);
  for (const b of G.beams) b.t += dt;
  G.beams = G.beams.filter(b => b.t < b.ttl);
  for (const t of G.texts) { t.t += dt; t.y -= 26 * dt; }
  G.texts = G.texts.filter(t => t.t < 0.9);
  G.shake = Math.max(0, G.shake - dt * 26);
  G.coreFlash = Math.max(0, G.coreFlash - dt);
  G.leakFlash = Math.max(0, G.leakFlash - dt * 1.6);
}

/* ---------------- wave flow ---------------- */
function checkWaveEnd() {
  if (G.phase !== 'combat') return;
  if (G.spawnQueue.length || G.enemies.length) return;
  const w = G.wave;
  const bonus = 25 + w * 2;
  const interest = Math.min(G.mods.interestCap, Math.floor(G.gold * G.mods.interestRate));
  G.gold += bonus + interest; G.score += 150 + w * 10; G.lastBonus = bonus; G.lastInterest = interest;
  setMsg('Wave ' + w + ' cleared — bonus +' + bonus + (interest ? ', interest +' + interest : ''));
  AudioSys.SFX.coin();
  if (w === 20 && !G.won) {
    G.won = true; G.phase = 'draft'; /* draft after victory overlay */
    if (G.score > best) { best = G.score; saveBest(); }
    $('winStats').textContent = 'Score ' + G.score + ' · Best ' + best + ' · Kills ' + G.kills +
      ' · Core ' + G.lives + '/20 · Leaks ' + G.leaks + ' · Gold earned ' + G.earned;
    showOverlay('winOv'); AudioSys.SFX.victory();
  } else {
    openDraft();
  }
  refreshHUD();
}
function draftValueLine(id) {
  const m = G.mods, x = v => '×' + v.toFixed(2);
  switch (id) {
    case 'dmg': return 'Damage ' + x(m.dmg) + ' → ' + x(m.dmg * 1.12);
    case 'rate': return 'Fire rate ' + x(m.rate) + ' → ' + x(m.rate * 1.10);
    case 'range': return 'Range ' + x(m.range) + ' → ' + x(m.range * 1.08);
    case 'chain': return 'Arc jumps +' + m.chain + ' → +' + (m.chain + 1);
    case 'frost': return 'Frost slow +' + Math.round(m.frost * 100) + '% → +' + Math.round((m.frost + 0.08) * 100) + '%';
    case 'greed': return 'Bounty ' + x(m.greed) + ' → ' + x(m.greed * 1.12);
    case 'link': return 'Per link +' + Math.round(m.linkBonus * 100) + '% → +' + Math.round((m.linkBonus + 0.06) * 100) + '% fire rate';
    case 'splash': return 'Splash ' + x(m.splash) + ' → ' + x(m.splash * 1.3);
    case 'interest': return 'Interest ' + (m.interestRate * 100).toFixed(0) + '% (cap ' + m.interestCap + ') → ' + ((m.interestRate + 0.01) * 100).toFixed(0) + '% (cap ' + (m.interestCap + 15) + ')';
    case 'plating': return 'Core ' + G.lives + ' → ' + Math.min(30, G.lives + 3);
    case 'fund': return 'Gold ' + Math.floor(G.gold) + ' → ' + (Math.floor(G.gold) + 80);
    case 'crit': return 'Crit chance ' + Math.round(m.crit * 100) + '% → ' + Math.round((m.crit + 0.08) * 100) + '%';
    case 'frostbite': return 'Damage vs slowed +' + Math.round(m.frostbite * 100) + '% → +' + Math.round((m.frostbite + 0.12) * 100) + '%';
    default: return '';
  }
}
function openDraft() {
  G.phase = 'draft';
  const avail = DRAFTS.filter(d => (G.draftStacks[d.id] || 0) < d.max);
  const picks = [];
  const pool = avail.slice();
  while (picks.length < 3 && pool.length) {
    const i = Math.floor(Math.random() * pool.length);
    picks.push(pool.splice(i, 1)[0]);
  }
  while (picks.length < 3) picks.push(DRAFTS.find(d => d.id === 'fund'));
  const box = $('draftCards'); box.innerHTML = '';
  $('draftSub').textContent = 'Wave ' + G.wave + ' cleared · bonus +' + G.lastBonus + (G.lastInterest ? ' · interest +' + G.lastInterest : '') + ' — choose one upgrade';
  for (const d of picks) {
    const b = document.createElement('button');
    b.className = 'dcard';
    const stacks = G.draftStacks[d.id] || 0;
    b.innerHTML = '<div class="dn"></div><div class="dd"></div><div class="dv"></div><div class="dl"></div>';
    b.querySelector('.dn').textContent = d.name;
    b.querySelector('.dd').textContent = d.desc;
    b.querySelector('.dv').textContent = draftValueLine(d.id);
    b.querySelector('.dl').textContent = d.max >= 99 ? 'REPEATABLE' : 'LEVEL ' + stacks + ' / ' + d.max;
    b.onclick = () => {
      G.draftStacks[d.id] = (G.draftStacks[d.id] || 0) + 1;
      d.apply(G);
      hideOverlay('draft'); G.phase = 'build';
      AudioSys.SFX.draft(); showBonus(); showInfo(); refreshHUD();
      setMsg(d.name + ' installed. Build, then start wave ' + (G.wave + 1) + '.');
    };
    box.appendChild(b);
  }
  showOverlay('draft');
  AudioSys.SFX.draft();
}
function gameOver() {
  G.phase = 'over';
  if (G.score > best) { best = G.score; saveBest(); }
  $('endTitle').textContent = 'CORE DOWN';
  $('endSub').textContent = 'The grid falls silent on wave ' + G.wave;
  const buildList = DRAFTS.filter(d => (G.draftStacks[d.id] || 0) > 0)
    .map(d => d.name + ' ×' + G.draftStacks[d.id]).join(' · ');
  $('endStats').innerHTML =
    'Score <b>' + G.score + '</b> · Best <b>' + best + '</b><br>' +
    'Waves held <b>' + Math.max(0, G.wave - 1) + '</b> · Kills <b>' + G.kills + '</b> · Leaks <b>' + G.leaks + '</b><br>' +
    'Gold earned <b>' + G.earned + '</b> · Towers built <b>' + G.built + '</b>' +
    (buildList ? '<br><span style="font-size:12.5px;color:#8aa3c2">' + buildList + '</span>' : '');
  showOverlay('endOv');
  AudioSys.SFX.gameover();
}

/* ---------------- fx helpers ---------------- */
let msgSeq = 0;
function setMsg(s) {
  $('msg').textContent = s;
  const my = ++msgSeq;
  setTimeout(() => { if (my === msgSeq) $('msg').textContent = ''; }, 4600);
}
function showBanner(s, cls) {
  const b = $('banner');
  b.textContent = s; b.className = cls || '';
  void b.offsetWidth; b.classList.add('pop');
}
function showOverlay(id) { $(id).classList.add('show'); }
function hideOverlay(id) { $(id).classList.remove('show'); }

/* ---------------- HUD / panel ---------------- */
function updateHints() {
  const hint = $('hint'), pal = $('palette'), bw = $('btnWave');
  let txt = '';
  if (G.phase === 'build' && G.wave === 0) {
    if (G.towers.length === 0 && !G.placing) txt = '① Pick a tower card on the right — or press 1–5';
    else if (G.placing && G.towers.length === 0) txt = '② Click a glowing cell to build. Towers block the road — enemies must path around them';
    else if (G.towers.length < 3) txt = '③ Towers within 2 cells link up: +10% fire rate per link. Watch the ghost preview';
    else txt = '④ Ready? Press START WAVE (or Space). You can keep building during the wave';
  }
  hint.textContent = txt;
  hint.classList.toggle('show', !!txt);
  pal.classList.toggle('glow', !!txt && G.towers.length === 0 && !G.placing);
  bw.classList.toggle('pulse', !!txt && G.towers.length >= 3);
}
function refreshHUD() {
  $('uiGold').textContent = Math.floor(G.gold);
  $('uiLives').textContent = G.lives;
  $('uiWave').textContent = G.phase === 'menu' ? '–' : Math.max(1, G.wave + (G.phase === 'build' ? 1 : 0)) + (G.endless ? ' ∞' : ' / 20');
  $('uiScore').textContent = G.score;
  $('uiFoes').textContent = G.enemies.length + G.spawnQueue.length;
  const bw = $('btnWave');
  if (G.phase === 'build') { bw.disabled = false; bw.textContent = 'START WAVE ' + (G.wave + 1) + ' ▸'; }
  else if (G.phase === 'combat') { bw.disabled = true; bw.textContent = 'WAVE ' + G.wave + ' INBOUND'; }
  else { bw.disabled = true; bw.textContent = 'START WAVE ▸'; }
  bw.classList.toggle('boss', G.phase === 'build' && (G.wave + 1) % 10 === 0);
  refreshPalette();
  updateHints();
}
function buildPalette() {
  const pal = $('palette'); pal.innerHTML = '';
  for (const key of TORDER) {
    const d = TOWERS[key];
    const el = document.createElement('div');
    el.className = 'tcard'; el.dataset.type = key;
    el.innerHTML = '<div class="ic"><canvas width="40" height="40"></canvas></div>' +
      '<div><div class="nm"></div><div class="ds"></div><div class="st"></div></div>' +
      '<div class="cost"><span class="g"></span><span class="key">KEY ' + d.key + '</span></div>';
    el.querySelector('.nm').textContent = d.name;
    el.querySelector('.ds').textContent = d.desc;
    el.querySelector('.st').textContent =
      key === 'frost' ? 'SLOW ' + Math.round(d.slow * 100) + '% · AURA · RNG ' + d.range :
      'DMG ' + d.dmg + ' · ' + d.rate + '/s · RNG ' + d.range +
      (d.chains ? ' · CHAIN×' + d.chains : '') + (d.splash ? ' · SPLASH' : '');
    el.querySelector('.g').textContent = d.cost + 'g';
    el.querySelector('.ic').style.color = d.color;
    el.onclick = () => { AudioSys.init(); setPlacing(G.placing === key ? null : key); };
    pal.appendChild(el);
    const ic = el.querySelector('canvas').getContext('2d');
    drawTowerShape(ic, key, 20, 21, 15, -Math.PI / 2, 1, 0);
  }
}
function refreshPalette() {
  document.querySelectorAll('.tcard').forEach(el => {
    const key = el.dataset.type;
    el.classList.toggle('sel', G.placing === key);
    el.classList.toggle('poor', G.gold < TOWERS[key].cost);
  });
}
function setPlacing(type) {
  if (type && G.gold < TOWERS[type].cost) { setMsg('Not enough gold for ' + TOWERS[type].name); AudioSys.SFX.error(); return; }
  G.placing = type; G.selected = null;
  AudioSys.SFX.click(); refreshPalette(); showInfo(); updateHints();
}
function selectTower(t) { G.selected = t; G.placing = null; refreshPalette(); showInfo(); }
function fmt(n) { return Math.round(n * 10) / 10; }
let infoSig = '';
function showInfo() {
  const body = $('infoBody'), btns = $('infoBtns');
  const sig = [G.selected ? G.selected.c + ',' + G.selected.r + ',' + G.selected.level + ',' + G.selected.links : '',
    G.placing || '', G.wave, G.phase,
    G.selected && upgradeCost(G.selected) !== null ? (G.gold >= upgradeCost(G.selected) ? 1 : 0) : '',
    Math.round(G.mods.dmg * 100), Math.round(G.mods.rate * 100)].join('|');
  if (sig === infoSig && btns.childNodes.length) return;
  infoSig = sig;
  btns.innerHTML = '';
  const t = G.selected;
  if (t) {
    const st = towerStats(t);
    let lines = '<b>' + t.def.name + '</b> · LV ' + t.level + '<br>';
    if (t.type === 'frost') lines += 'Slow <b>' + Math.round(st.slow * 100) + '%</b> · Aura DPS <b>' + fmt(st.dmg * 4) + '</b><br>';
    else lines += 'DMG <b>' + fmt(st.dmg) + '</b> · Rate <b>' + fmt(st.rate) + '/s</b><br>';
    lines += 'Range <b>' + fmt(st.range / CELL) + '</b> cells · Links <b>' + t.links + '</b>' +
      (t.type === 'arc' ? '<br>Chain jumps <b>' + st.chains + '</b>' : '') +
      (t.type === 'mortar' ? '<br>Splash <b>' + fmt(st.splash / CELL) + '</b> cells' : '') +
      '<br>Invested <b>' + t.invested + 'g</b>';
    if (t.level < 3) {
      const lv = t.level - 1;
      const nd = st.dmg * LV_DMG[lv + 1] / LV_DMG[lv];
      const nr = st.range * LV_RNG[lv + 1] / LV_RNG[lv] / CELL;
      lines += '<br><span style="color:#7dffb0">LV ' + (t.level + 1) + ': ' +
        (t.type === 'frost' ? 'Slow ' + Math.round(Math.min(0.75, st.slow + 0.04) * 100) + '%' : 'DMG ' + fmt(st.dmg) + ' → ' + fmt(nd)) +
        ' · RNG ' + fmt(st.range / CELL) + ' → ' + fmt(nr) + '</span>';
    }
    body.innerHTML = lines;
    const uc = upgradeCost(t);
    const up = document.createElement('button');
    up.className = 'abtn';
    up.textContent = uc === null ? 'MAX LEVEL' : 'Upgrade → LV ' + (t.level + 1) + ' · ' + uc + 'g';
    up.disabled = uc === null || G.gold < uc;
    up.onclick = () => upgradeTower(t);
    const sell = document.createElement('button');
    sell.className = 'abtn sell';
    sell.textContent = 'Sell · +' + Math.round(t.invested * 0.7) + 'g';
    sell.onclick = () => sellTower(t);
    btns.appendChild(up); btns.appendChild(sell);
  } else if (G.placing) {
    const d = TOWERS[G.placing];
    body.innerHTML = 'Placing <b>' + d.name + '</b> — ' + d.cost + 'g<br>' + d.desc +
      '<br>' + (G.placing === 'frost' ? 'Slow <b>' + Math.round(d.slow * 100) + '%</b> aura' :
        'DMG <b>' + d.dmg + '</b> · Rate <b>' + d.rate + '/s</b>') +
      ' · Range <b>' + d.range + '</b> cells' +
      '<br><span style="color:#7188a6">Green = buildable. Yellow lines preview Chain-Links. Right-click / Esc to stop.</span>';
  } else {
    const comp = waveComp(G.wave + 1);
    const counts = {};
    for (const k of comp) counts[k] = (counts[k] || 0) + 1;
    const parts = Object.keys(counts).map(k => counts[k] + ' ' + ENEMIES[k].label);
    const bossNext = (G.wave + 1) % 10 === 0;
    body.innerHTML = '<b>Next wave ' + (G.wave + 1) + '</b> (' + comp.length + ' hostiles): ' + parts.join(', ') +
      (bossNext ? '<br><b style="color:#ff7d9c">⚠ DREADNOUGHT boss — it spawns mites and hits the core for 10.</b>' : '') +
      '<br><span style="color:#7188a6">Click a placed tower to upgrade or sell it. The dashed line is the road your towers create.</span>';
  }
}
function showBonus() {
  const parts = [];
  for (const d of DRAFTS) {
    const n = G.draftStacks[d.id] || 0;
    if (n > 0) parts.push(d.name + ' ×' + n);
  }
  $('bonusBody').innerHTML = parts.length ? parts.join('<br>') : 'None yet. Clear a wave to draft one.';
}

/* ---------------- tower / enemy drawing ---------------- */
function drawTowerShape(g, type, x, y, s, angle, level, time) {
  const col = TOWERS[type].color;
  g.save(); g.translate(x, y);
  g.fillStyle = 'rgba(8,14,30,0.9)';
  g.strokeStyle = col; g.lineWidth = 2;
  g.beginPath(); g.arc(0, 0, s + 3, 0, 7); g.fill(); g.globalAlpha = 0.55; g.stroke(); g.globalAlpha = 1;
  g.fillStyle = col;
  if (type === 'pulse') {
    g.rotate(angle);
    g.beginPath(); g.moveTo(s + 5, 0); g.lineTo(-3, -5); g.lineTo(-3, 5); g.closePath(); g.fill();
    g.beginPath(); g.arc(0, 0, s * 0.45, 0, 7); g.fill();
  } else if (type === 'rail') {
    g.rotate(angle);
    g.fillRect(-2, -3, s + 10, 6);
    g.save(); g.rotate(-angle);
    g.beginPath(); g.moveTo(0, -s * 0.62); g.lineTo(s * 0.62, 0); g.lineTo(0, s * 0.62); g.lineTo(-s * 0.62, 0); g.closePath();
    g.globalAlpha = 0.85; g.fill(); g.restore();
  } else if (type === 'frost') {
    g.rotate(time * 0.4);
    for (let i = 0; i < 3; i++) { g.rotate(Math.PI / 3); g.fillRect(-s * 0.85, -1.6, s * 1.7, 3.2); }
    g.beginPath(); g.arc(0, 0, s * 0.34, 0, 7); g.fillStyle = '#e8fbff'; g.fill();
  } else if (type === 'arc') {
    g.beginPath(); g.moveTo(0, -s * 0.8); g.lineTo(s * 0.66, s * 0.5); g.lineTo(-s * 0.66, s * 0.5); g.closePath(); g.fill();
    g.beginPath(); g.arc(0, -s * 0.92, 4.5 + Math.sin(time * 6) * 1.2, 0, 7); g.fillStyle = '#fff6c9'; g.fill();
  } else if (type === 'mortar') {
    g.fillRect(-s * 0.7, -s * 0.7, s * 1.4, s * 1.4);
    g.rotate(angle);
    g.fillRect(0, -5, s + 4, 10);
    g.beginPath(); g.arc(0, 0, s * 0.4, 0, 7); g.fillStyle = '#2a1503'; g.fill();
  }
  g.restore();
  if (level > 1) {
    g.fillStyle = '#ffd76a';
    for (let i = 0; i < level - 1; i++) { g.beginPath(); g.arc(x - 6 + i * 12, y + s + 9, 3, 0, 7); g.fill(); }
  }
}
function drawEnemyShape(g, e, time) {
  const col = e.def.color, r = e.def.r;
  g.save(); g.translate(e.x, e.y);
  g.drawImage(glowSprite(col), -r * 2.1, -r * 2.1, r * 4.2, r * 4.2);
  g.fillStyle = col; g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.4;
  const poly = n => { g.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; const px = Math.cos(a) * r, py = Math.sin(a) * r; i ? g.lineTo(px, py) : g.moveTo(px, py); } g.closePath(); };
  if (e.type === 'drifter') { g.rotate(e.angle); g.beginPath(); g.moveTo(r, 0); g.lineTo(-r * 0.8, -r * 0.7); g.lineTo(-r * 0.8, r * 0.7); g.closePath(); g.fill(); g.stroke(); }
  else if (e.type === 'speeder') { g.rotate(e.angle); g.beginPath(); g.moveTo(r + 4, 0); g.lineTo(-r, -r * 0.55); g.lineTo(-r * 0.4, 0); g.lineTo(-r, r * 0.55); g.closePath(); g.fill(); g.stroke(); }
  else if (e.type === 'bulwark') { g.rotate(time * 0.5); poly(6); g.fill(); g.stroke(); g.rotate(-time * 0.9); g.fillStyle = '#2a1050'; g.beginPath(); g.arc(0, 0, r * 0.45, 0, 7); g.fill(); }
  else if (e.type === 'splitter') { g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.stroke(); g.fillStyle = 'rgba(10,40,20,0.85)'; g.beginPath(); g.arc(0, 0, r * 0.45, 0, 7); g.fill(); }
  else if (e.type === 'mite') { g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }
  else if (e.type === 'weaver') { g.rotate(Math.PI / 4 + Math.sin(time * 5) * 0.2); g.fillRect(-r * 0.78, -r * 0.78, r * 1.56, r * 1.56); g.strokeRect(-r * 0.78, -r * 0.78, r * 1.56, r * 1.56); }
  else if (e.type === 'boss') {
    g.rotate(time * 0.35); poly(6); g.fill(); g.stroke();
    g.rotate(-time * 0.7); g.strokeStyle = '#ffd7de'; poly(4); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 7 + Math.sin(time * 4) * 2, 0, 7); g.fill();
  }
  if (e.flash > 0) { g.globalAlpha = e.flash * 6; g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.globalAlpha = 1; }
  if (e.frostSlow > 0) { g.globalAlpha = 0.4; g.fillStyle = '#bff4ff'; g.beginPath(); g.arc(0, 0, r * 0.9, 0, 7); g.fill(); g.globalAlpha = 1; }
  g.restore();
  if (e.hp < e.maxHp) {
    const w = r * 2, pct = clamp(e.hp / e.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(e.x - r, e.y - r - 11, w, 4.5);
    ctx.fillStyle = pct > 0.45 ? '#5dff9d' : pct > 0.2 ? '#ffd76a' : '#ff5d7a';
    ctx.fillRect(e.x - r, e.y - r - 11, w * pct, 4.5);
  }
}

/* ---------------- render ---------------- */
let RS = 1;
function render() {
  const shX = G.shake ? (Math.random() * 2 - 1) * G.shake : 0;
  const shY = G.shake ? (Math.random() * 2 - 1) * G.shake : 0;
  ctx.setTransform(RS, 0, 0, RS, shX * RS, shY * RS);
  ctx.drawImage(bgCanvas, 0, 0);
  const time = G.time;

  /* path preview */
  if (G.phase === 'build' || G.placing) {
    const pts = currentPath();
    ctx.save();
    ctx.strokeStyle = 'rgba(120,200,255,0.4)'; ctx.lineWidth = 3; ctx.setLineDash([10, 12]);
    ctx.lineDashOffset = -time * 40;
    ctx.beginPath();
    pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke(); ctx.restore();
  }
  /* link lines + energy pulses travelling the resonance network
     (solid lines + dots: dashed strokes are very slow in software canvas) */
  ctx.save();
  for (let i = 0; i < G.towers.length; i++) for (let j = i + 1; j < G.towers.length; j++) {
    const a = G.towers[i], b = G.towers[j];
    if (Math.max(Math.abs(a.c - b.c), Math.abs(a.r - b.r)) <= 2) {
      const strong = G.selected === a || G.selected === b;
      ctx.strokeStyle = strong ? 'rgba(255,230,120,0.6)' : 'rgba(140,220,255,0.16)';
      ctx.lineWidth = strong ? 2 : 1.2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      const frac = (time * 0.55 + i * 0.37 + j * 0.13) % 1;
      ctx.fillStyle = strong ? 'rgba(255,240,170,0.95)' : 'rgba(160,225,255,0.55)';
      ctx.beginPath();
      ctx.arc(a.x + (b.x - a.x) * frac, a.y + (b.y - a.y) * frac, strong ? 2.6 : 1.9, 0, 7);
      ctx.fill();
    }
  }
  ctx.restore();

  /* spawn portal & core */
  const sx = cellCX(SPAWN.c), sy = cellCY(SPAWN.r);
  ctx.save();
  ctx.strokeStyle = '#ff5d7a'; ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(sx, sy, 12 + i * 7, time * (1.4 + i * 0.4) + i, time * (1.4 + i * 0.4) + i + 4.2);
    ctx.globalAlpha = 0.75 - i * 0.2; ctx.stroke();
  }
  ctx.restore();
  const cx = cellCX(CORE.c), cy = cellCY(CORE.r);
  const lowHp = G.lives <= 6;
  const coreGlow = 124 + G.coreFlash * 90 + Math.sin(time * 3) * 6;
  ctx.drawImage(glowSprite(lowHp || G.coreFlash > 0.25 ? '#ff3860' : '#38f2a6'), cx - coreGlow / 2, cy - coreGlow / 2, coreGlow, coreGlow);
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(time * 0.6);
  ctx.strokeStyle = lowHp ? '#ff5d7a' : '#38f2a6'; ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const px = Math.cos(a) * 24, py = Math.sin(a) * 24; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
  ctx.closePath(); ctx.stroke();
  ctx.rotate(-time * 1.3);
  ctx.fillStyle = '#eafff5'; ctx.beginPath(); ctx.arc(0, 0, 8 + Math.sin(time * 3) * 1.6, 0, 7); ctx.fill();
  ctx.restore();

  /* frost auras (under everything else mobile) */
  for (const t of G.towers) {
    if (t.type !== 'frost') continue;
    const st = towerStats(t);
    ctx.fillStyle = 'rgba(140,230,255,0.05)';
    ctx.beginPath(); ctx.arc(t.x, t.y, st.range, 0, 7); ctx.fill();
  }
  /* towers */
  for (const t of G.towers) {
    ctx.drawImage(glowSprite(t.def.color), t.x - 40, t.y - 40, 80, 80);
    const pop = 1 + Math.max(0, t.fireAnim) * 0.55;
    drawTowerShape(ctx, t.type, t.x, t.y, 17 * pop, t.angle, t.level, time);
    if (t.fireAnim > 0 && t.type !== 'frost') {
      const mx = t.x + Math.cos(t.angle) * 25, my = t.y + Math.sin(t.angle) * 25;
      ctx.drawImage(glowSprite('#ffffff'), mx - 13, my - 13, 26, 26);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(mx, my, 3.2, 0, 7); ctx.fill();
    }
    if ((t.type === 'rail' || t.type === 'mortar' || t.type === 'arc') && t.cdMax && t.cd > 0) {
      const frac = 1 - t.cd / t.cdMax;
      ctx.strokeStyle = t.def.color; ctx.globalAlpha = 0.25 + frac * 0.55; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(t.x, t.y, 23, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
  /* selected range */
  const rangeOf = G.selected ? towerStats(G.selected).range : (G.placing && G.hover ? TOWERS[G.placing].range * CELL * G.mods.range : 0);
  /* enemies */
  for (const e of G.enemies) drawEnemyShape(ctx, e, time);
  /* projectiles */
  for (const p of G.projs) {
    if (p.kind === 'bolt') {
      ctx.drawImage(glowSprite(p.color), p.x - 15, p.y - 15, 30, 30);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, p.y, 2.6, 0, 7); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 9, 4, 0, 0, 7); ctx.fill();
      ctx.drawImage(glowSprite(p.color), p.x - 16, p.y - (p.z || 0) - 16, 32, 32);
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y - (p.z || 0), 5.5, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,159,104,0.5)'; ctx.beginPath(); ctx.arc(p.tx, p.ty, 12 + Math.sin(time * 9) * 2, 0, 7); ctx.stroke();
    }
  }
  /* beams */
  for (const b of G.beams) {
    const a = 1 - b.t / b.ttl;
    ctx.save(); ctx.globalAlpha = a;
    for (const pass of [[b.width * 2.6, 0.25], [b.width, 0.95]]) {
      ctx.strokeStyle = b.color; ctx.lineWidth = pass[0]; ctx.globalAlpha = a * pass[1];
      ctx.beginPath();
      for (let i = 0; i < b.pts.length; i++) {
        const [x, y] = b.pts[i];
        if (i === 0) { ctx.moveTo(x, y); continue; }
        if (b.jag && i < b.pts.length) {
          const [px, py] = b.pts[i - 1];
          const mx = (px + x) / 2 + (Math.random() * 14 - 7), my = (py + y) / 2 + (Math.random() * 14 - 7);
          ctx.lineTo(mx, my);
        }
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  /* particles & texts */
  for (const p of G.parts) {
    const k = 1 - p.t / p.ttl;
    if (p.ring) {
      ctx.strokeStyle = p.color; ctx.globalAlpha = k * 0.8; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (p.t / p.ttl) + 4, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    } else {
      ctx.globalAlpha = k; ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * k + 0.4, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    }
  }
  ctx.textAlign = 'center';
  for (const t of G.texts) {
    const pop = 1 + Math.max(0, 0.18 - t.t) * 1.6;
    ctx.font = '800 ' + Math.round((t.size || 13) * pop) + 'px "Segoe UI", Arial';
    ctx.globalAlpha = 1 - t.t / 0.9; ctx.fillStyle = t.color;
    ctx.fillText(t.str, t.x, t.y);
  }
  ctx.globalAlpha = 1;

  /* placement ghost / selection ring */
  if (G.selected) {
    const t = G.selected, st = towerStats(t);
    ctx.strokeStyle = 'rgba(255,215,106,0.75)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(t.x, t.y, st.range, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,215,106,0.9)';
    ctx.strokeRect(t.x - CELL / 2 + 3, t.y - CELL / 2 + 3, CELL - 6, CELL - 6);
  }
  if (G.placing && G.hover) {
    const { c, r } = G.hover, err = canPlace(c, r);
    const x = GX + c * CELL, y = GY + r * CELL;
    ctx.fillStyle = err ? 'rgba(255,60,90,0.25)' : 'rgba(90,255,160,0.20)';
    ctx.fillRect(x + 2, y + 2, CELL - 4, CELL - 4);
    ctx.strokeStyle = TOWERS[G.placing].color; ctx.globalAlpha = 0.5; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(cellCX(c), cellCY(r), rangeOf, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.globalAlpha = 0.75;
    drawTowerShape(ctx, G.placing, cellCX(c), cellCY(r), 17, -Math.PI / 2, 1, time);
    ctx.globalAlpha = 1;
    /* preview Chain-Links this placement would form */
    const nbrs = G.towers.filter(t => Math.max(Math.abs(t.c - c), Math.abs(t.r - r)) <= 2);
    if (nbrs.length && !err) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,230,120,0.75)'; ctx.lineWidth = 1.8;
      for (const t of nbrs) { ctx.beginPath(); ctx.moveTo(cellCX(c), cellCY(r)); ctx.lineTo(t.x, t.y); ctx.stroke(); }
      ctx.restore();
      const bonus = Math.round(Math.min(3, nbrs.length) * G.mods.linkBonus * 100);
      ctx.font = '800 13px "Segoe UI", Arial'; ctx.textAlign = 'center';
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText('+' + nbrs.length + ' link' + (nbrs.length > 1 ? 's' : '') + ' · +' + bonus + '% fire rate', cellCX(c), cellCY(r) - 30);
    }
  } else if (!G.placing && G.hover && G.phase !== 'menu') {
    ctx.strokeStyle = 'rgba(160,210,255,0.35)'; ctx.lineWidth = 1.4;
    ctx.strokeRect(GX + G.hover.c * CELL + 2, GY + G.hover.r * CELL + 2, CELL - 4, CELL - 4);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/* ---------------- input ---------------- */
let mouse = { x: 0, y: 0 };
function toLogical(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: (e.clientX - rect.left) / rect.width * W, y: (e.clientY - rect.top) / rect.height * H };
}
canvas.addEventListener('mousemove', e => { mouse = toLogical(e); G.hover = cellAt(mouse.x, mouse.y); });
canvas.addEventListener('click', e => {
  AudioSys.init();
  if (G.paused || (G.phase !== 'build' && G.phase !== 'combat')) return;
  const cell = cellAt(mouse.x, mouse.y);
  if (G.placing) {
    if (cell) {
      const pt = G.placing;
      if (placeTower(pt, cell.c, cell.r) && G.gold < TOWERS[pt].cost) {
        G.placing = null; refreshPalette(); showInfo();
        setMsg('Out of gold for another ' + TOWERS[pt].name);
      }
    }
    return;
  }
  if (cell) {
    const t = towerAt(cell.c, cell.r);
    if (t) { selectTower(t); AudioSys.SFX.click(); }
    else if (G.selected) { G.selected = null; showInfo(); }
  }
});
canvas.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (G.placing) { G.placing = null; refreshPalette(); showInfo(); }
  else if (G.selected) { G.selected = null; showInfo(); }
});
window.addEventListener('keydown', e => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (k >= '1' && k <= '5') { AudioSys.init(); setPlacing(TORDER[+k - 1]); }
  else if (k === ' ') { e.preventDefault(); if (G.phase === 'build' && !G.paused) startWave(); }
  else if (k === 'f') toggleSpeed();
  else if (k === 'p') togglePause();
  else if (k === 'm') toggleMute();
  else if (k === 'escape') {
    if (G.placing) { G.placing = null; refreshPalette(); showInfo(); }
    else if (G.selected) { G.selected = null; showInfo(); }
  }
});
function toggleSpeed() { G.speed = G.speed >= 3 ? 1 : G.speed + 1; $('btnSpeed').textContent = G.speed + '×'; AudioSys.SFX.click(); }
function togglePause() {
  if (G.phase !== 'build' && G.phase !== 'combat') return;
  G.paused = !G.paused;
  if (G.paused) showOverlay('pauseOv'); else hideOverlay('pauseOv');
  AudioSys.SFX.click();
}
function toggleMute() {
  AudioSys.init();
  AudioSys.setMuted(!AudioSys.muted);
  $('btnMute').classList.toggle('off', AudioSys.muted);
}
$('btnWave').onclick = () => { AudioSys.init(); startWave(); };
$('btnSpeed').onclick = toggleSpeed;
$('btnPause').onclick = togglePause;
$('btnMute').onclick = toggleMute;
$('btnResume').onclick = togglePause;
function startRun() {
  const keepBest = best;
  G = freshState(); G.phase = 'build'; best = keepBest;
  computeDist(); recountLinks();
  hideOverlay('menu'); hideOverlay('endOv'); hideOverlay('pauseOv'); hideOverlay('winOv'); hideOverlay('draft');
  AudioSys.init(); AudioSys.startMusic();
  refreshHUD(); showInfo(); showBonus();
  setMsg('Build your maze, then start wave 1. The dashed line is the road.');
  updateHints();
  showBanner('DEFEND THE CORE');
}
$('btnStart').onclick = startRun;
$('btnRestart').onclick = startRun;
$('btnRestart2').onclick = startRun;
$('btnEndless').onclick = () => { hideOverlay('winOv'); G.endless = true; openDraft(); };

/* ---------------- scaling ---------------- */
function fit() {
  const s = Math.min(window.innerWidth / W, window.innerHeight / H);
  const wrap = $('wrap');
  wrap.style.left = ((window.innerWidth - W * s) / 2) + 'px';
  wrap.style.top = ((window.innerHeight - H * s) / 2) + 'px';
  wrap.style.transform = 'scale(' + s + ')';
  const rs = Math.min(2, Math.max(1, s * (window.devicePixelRatio || 1)));
  const bw = Math.round(W * rs), bh = Math.round(H * rs);
  if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
  RS = rs;
}
window.addEventListener('resize', fit);

/* ---------------- main loop ---------------- */
let lastT = performance.now(), hudT = 0, readySent = false, lastVig = -1;
const vignetteEl = $('vignette');
function loop(nowMs) {
  requestAnimationFrame(loop);
  let dt = Math.min(0.05, (nowMs - lastT) / 1000); lastT = nowMs;
  if (G.hitStop > 0) { G.hitStop -= dt; dt *= 0.22; }
  const vig = Math.max(G.leakFlash * 0.85,
    (G.lives <= 6 && (G.phase === 'combat' || G.phase === 'build')) ? 0.30 + Math.sin(nowMs / 280) * 0.13 : 0);
  if (Math.abs(vig - lastVig) > 0.01) { lastVig = vig; vignetteEl.style.opacity = vig.toFixed(3); }
  if (!G.paused && G.phase !== 'menu') {
    const sdt = dt * G.speed;
    G.time += sdt;
    if (G.phase === 'combat') {
      if (G.spawnQueue.length) {
        G.spawnT -= sdt;
        if (G.spawnT <= 0 && G.enemies.length < 150) { spawnEnemy(G.spawnQueue.shift()); G.spawnT = G.spawnInterval; }
      }
      updateEnemies(sdt);
      if (G.phase === 'combat') { updateTowers(sdt); updateProjs(sdt); }
      checkWaveEnd();
      hudT -= sdt;
      if (hudT <= 0) { hudT = 0.15; refreshHUD(); if (G.selected) showInfo(); }
    }
    updateFx(sdt);
  } else {
    G.time += dt * 0.4;
    updateFx(dt * 0.4);
  }
  render();
  if (!readySent) {
    readySent = true;
    try { window.dispatchEvent(new Event('og:ready')); } catch (e) {}
    try { document.documentElement.setAttribute('data-og-ready', '1'); } catch (e) {}
  }
}
buildPalette();
if (best > 0) $('menuBest').textContent = 'Best score on this device: ' + best + ' · Mouse + keyboard · Sound on recommended';
computeDist();
refreshHUD(); showInfo(); showBonus();
fit();
requestAnimationFrame(loop);
