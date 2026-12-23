// Tree Tosser - Copyright (c) 2026 Jumoo. Licensed under the GNU AGPL v3: see LICENSE.
// Levels mode: the levels, their obstacles, and the level map. Loaded before the main script in index.html
// and shares its globals (tree, P, CFG, groundH, ctx...), which exist by the time any of this runs.

// ---------------------------------------------------------------------------
// The levels. Each one fixes everything, so the same throw goes the same way every time (gusts and the sleigh aside).
//   thing: what you fire   target / zone: where, and how close counts   wind, gust: m/s, + = behind you
//   hill: height of the hills   terr: which hills   night, snow, noHint: conditions
//   third: how to earn the third star   obs: obstacles, heights are above the ground at x
// ---------------------------------------------------------------------------
const WORLDS = [{ name: 'NURSERY SLOPES', icon: '⛄', col: '#95d5b2' }, { name: 'WINDY WOODS', icon: '🌲', col: '#ffd166' }, { name: 'NORTH POLE', icon: '🌙', col: '#a5c8ff' }];
const LEVELS = [
  { name: 'First Flight', tip: 'Match the power to the yellow marker', noHintTip: 'No power marker on this one. Trust your gut', thing: 'tree', target: 60, zone: 25, wind: 0, gust: 0, hill: 0.3, terr: [0, 0, 0], third: 'bull', obs: [] },
  { name: 'Go Long', tip: 'Further means faster, and harder to steer', thing: 'tree', target: 120, zone: 22, wind: 0, gust: 0, hill: 0.5, terr: [1, 2, 0], third: 'perfect', obs: [] },
  { name: 'Mind the Snowman', tip: 'Aim high to clear him', thing: 'tree', target: 85, zone: 24, wind: 0, gust: 0, hill: 0.4, terr: [2, 0, 1], third: 'bull', obs: [{ k: 'snowman', x: 50, h: 17 }] },
  { name: 'Show Off', tip: 'Sprouts spin fast. Do a flip!', thing: 'sprout', target: 110, zone: 22, wind: 0, gust: 0, hill: 0.6, terr: [3, 1, 2], third: 'flips', n: 2, obs: [{ k: 'snowman', x: 45, h: 12 }, { k: 'snowman', x: 76, h: 16 }] },

  { name: 'Hot Air', tip: 'Santa is full of air, and it is windy', thing: 'santa', target: 80, zone: 13, wind: -5, gust: 2, hill: 0.6, terr: [0, 3, 1], third: 'perfect', obs: [] },
  { name: 'Over the Pines', tip: 'Clip a branch and you will tumble', thing: 'sprout', target: 105, zone: 18, wind: 4, gust: 2, hill: 0.7, terr: [4, 1, 0], third: 'bull', obs: [{ k: 'pine', x: 48, h: 19 }, { k: 'pine', x: 58, h: 24 }, { k: 'pine', x: 69, h: 20 }] },
  { name: 'Thread the Hoop', tip: 'Fly through the hoop for the third star', thing: 'gonk', target: 125, zone: 18, wind: 2, gust: 2, hill: 0.7, terr: [1, 4, 3], third: 'hoops', obs: [{ k: 'pine', x: 40, h: 14 }, { k: 'hoop', x: 66, y: 27, r: 5.5, a: 0 }] },
  { name: 'The Clearing', tip: 'Drop it in between the trees', thing: 'spruce', target: 110, zone: 15, wind: -3, gust: 4, hill: 0.8, terr: [2, 2, 2], third: 'bull', obs: [{ k: 'pine', x: 72, h: 20 }, { k: 'pine', x: 82, h: 16 }, { k: 'pine', x: 136, h: 22 }] },

  { name: 'Thin Ice', tip: 'Land short and slide into the zone', thing: 'tree', target: 122, zone: 15, wind: 2, gust: 2, hill: 0.4, terr: [0, 1, 4], night: true, third: 'bull', obs: [{ k: 'ice', x: 80, x2: 142 }] },
  { name: 'Stick the Landing', tip: 'Land the wreath on its stick, or it snaps and rolls away', thing: 'wreath', target: 120, zone: 15, wind: -2, gust: 3, hill: 0.7, terr: [3, 3, 0], night: true, noHint: true, third: 'bull', obs: [{ k: 'snowman', x: 55, h: 15 }] },
  { name: 'Sleigh Crossing', tip: 'Wait for a gap before you fire', thing: 'gonk', target: 150, zone: 15, wind: -3, gust: 3, hill: 0.8, terr: [5, 2, 1], night: true, noHint: true, third: 'bull', obs: [{ k: 'sleigh', x: 75, y: 30, span: 30, period: 9 }, { k: 'pine', x: 118, h: 17 }] },
  { name: 'The Big One', tip: 'Both hoops, one rocket. Good luck!', thing: 'rocket', target: 190, zone: 14, wind: 3, gust: 4, hill: 0.9, terr: [2, 5, 3], night: true, noHint: true, snow: 900, third: 'hoops',
    obs: [{ k: 'pine', x: 46, h: 18 }, { k: 'hoop', x: 75, y: 34, r: 6, a: 0.2 }, { k: 'sleigh', x: 110, y: 16, span: 22, period: 8 }, { k: 'hoop', x: 145, y: 30, r: 7, a: -0.7 }, { k: 'snowman', x: 168, h: 11 }] },
];
const THIRD = {
  bull: () => 'Hit the bullseye, upright', perfect: () => 'Land it perfectly upright', flips: l => `Do ${l.n} full flips and land upright`,
  hoops: l => l.obs.filter(o => o.k === 'hoop').length > 1 ? 'Fly through both hoops and land upright' : 'Fly through the hoop and land upright',
};
// Difficulty: zone and wind (and gusts) are multiplied by these. hint: true / false overrides the level's own setting
const DIFFS = {
  easy: { name: 'EASY', col: '#95d5b2', zone: 1.4, wind: 0.5, throws: 5, hint: true },
  normal: { name: 'NORMAL', col: '#ffd166', zone: 1, wind: 1, throws: 3 },
  hard: { name: 'HARD', col: '#ff8fa3', zone: 0.8, wind: 1.4, throws: 2, hint: false },
};
const DIFF_KEYS = Object.keys(DIFFS);
let diffKey = 'normal';
try { if (DIFFS[localStorage.getItem('treetoss.difficulty')]) diffKey = localStorage.getItem('treetoss.difficulty'); } catch { }
const diff = () => DIFFS[diffKey];
function setDiff(k) {
  if (lvl || !DIFFS[k] || k === diffKey) return;
  diffKey = k; try { localStorage.setItem('treetoss.difficulty', k); } catch { } sfx.click();
}
const levelAt = i => {
  const l = LEVELS[i], d = diff(), noHint = d.hint === undefined ? l.noHint : !d.hint;
  return { ...l, noHint, tip: noHint && l.noHintTip || l.tip, zone: Math.round(l.zone * d.zone), wind: l.wind * d.wind, gust: l.gust * d.wind };
};

let lvl = null, lvlIdx = 0, treesLeft = 3, lvlT = 0, obs = [], userCfg = null;
// Stars are kept separately for each difficulty, but two on any of them unlock the next level
const starStore = k => 'treetoss.levels' + (k === 'normal' ? '' : '.' + k);
const earned = {};
for (const k of DIFF_KEYS) { try { earned[k] = JSON.parse(localStorage.getItem(starStore(k)) || '[]'); } catch { } if (!Array.isArray(earned[k])) earned[k] = []; }
const starsFor = (i, k = diffKey) => earned[k][i] || 0, starTotal = () => LEVELS.reduce((t, _, i) => t + starsFor(i), 0);
const STARS_TO_UNLOCK = 2;
const unlocked = i => i === 0 || DIFF_KEYS.some(k => starsFor(i - 1, k) >= STARS_TO_UNLOCK || starsFor(i, k) > 0);   // (or already played)
const canMoveOn = () => lvlIdx === LEVELS.length - 1 ? result.stars >= STARS_TO_UNLOCK : result.stars > 0 && unlocked(lvlIdx + 1);
const nextToPlay = () => { const i = LEVELS.findIndex((_, i) => starsFor(i) < STARS_TO_UNLOCK); return i < 0 ? 0 : i; };
const aiming = () => mode === 'target' || !!lvl;   // modes with a target to hit

function startLevel(i) {
  leaveDaily(); leaveLevel();
  lvl = levelAt(i); lvlIdx = i; mode = 'levels'; treesLeft = diff().throws;
  // everyone plays levels with the standard physics, whatever the Nerdy things sliders say
  userCfg = { ...CFG };
  Object.assign(CFG, DEFAULTS, { snow: lvl.snow ?? userCfg.snow, tiltSens: userCfg.tiltSens, hilliness: lvl.hill, windGust: lvl.gust, targetRadius: lvl.zone });
  terr = lvl.terr.slice(); thingKey = lvl.thing; P = THINGS[thingKey];
  obs = lvl.obs.map(o => ({ ...o, x0: o.x, gy: groundH(o.x), hitT: 99, done: false }));
  trail = []; lastTrail = []; state = 'aim'; result = null; lvlT = 0;
  aimZoom = 0;   // zoomed out as far as it goes, to see what's in the way
  reset();
}
function leaveLevel() {
  if (!lvl) return;
  lvl = null; obs = []; Object.assign(CFG, userCfg); aimZoom = 1; trail = []; lastTrail = [];
  restoreOwnGame();
}
// Get a throw ready. The random numbers restart too, so you can learn from the last one.
function resetLevel() {
  if (treesLeft <= 0) treesLeft = diff().throws;
  target = lvl.target; rnd = mulberry32(hashStr('level|' + lvlIdx));
  for (const o of obs) { o.done = false; o.hitT = 99; }
}
function finishLevel(landedAt) {
  const miss = landedAt - target, up = result.type === 'perfect' || result.type === 'stand', inZone = Math.abs(miss) <= lvl.zone;
  result.miss = miss; result.flips = tree.flips || 0; result.inZone = inZone; result.up = up;
  result.bull = up && Math.abs(miss) <= lvl.zone * 0.12;
  const hoops = obs.filter(o => o.k === 'hoop');
  const extra = { bull: result.bull, perfect: result.type === 'perfect', flips: result.flips >= lvl.n, hoops: hoops.every(o => o.done) }[lvl.third];
  result.stars = !inZone ? 0 : !up ? 1 : extra ? 3 : 2;
  result.score = result.stars; result.newStars = result.stars > starsFor(lvlIdx);
  result.unlocks = result.stars >= STARS_TO_UNLOCK && lvlIdx < LEVELS.length - 1 && !unlocked(lvlIdx + 1);
  if (result.bull) { bullFall = 0; sfx.topple(); }
  if (result.newStars) { earned[diffKey][lvlIdx] = result.stars; try { localStorage.setItem(starStore(diffKey), JSON.stringify(Array.from(LEVELS, (_, i) => starsFor(i)))); } catch { } }
}

// ---------------------------------------------------------------------------
// Obstacles. Everything solid is a few capsules: a line from (x1, y1) to (x2, y2) with a radius
// ---------------------------------------------------------------------------
const SLEIGH = 1.7;
function capsules(o) {
  const x = o.x, y = o.gy;
  if (o.k === 'snowman') { const s = o.h / 2.35; return [[x, y + 0.5 * s, x, y + 0.5 * s, 0.57 * s], [x, y + 1.2 * s, x, y + 1.2 * s, 0.42 * s], [x, y + 1.75 * s, x, y + 2.1 * s, 0.26 * s]]; }
  if (o.k === 'pine') { const h = o.h; return [[x, y + 0.3 * h, x, y + 0.3 * h, 0.26 * h], [x, y + 0.52 * h, x, y + 0.52 * h, 0.19 * h], [x, y + 0.75 * h, x, y + 0.92 * h, 0.08 * h]]; }
  if (o.k === 'sleigh') { const s = SLEIGH, d = o.dir || 1; return [[x - d * 1.6 * s, y + o.y, x + d * 0.6 * s, y + o.y, 0.85 * s], [x + d * 2.6 * s, y + o.y, x + d * 3.9 * s, y + o.y, 0.6 * s]]; }
  return [];
}
// Closest points of two line segments (Ericson, Real-Time Collision Detection)
function closest(ax, ay, bx, by, cx, cy, dx, dy) {
  const k = v => Math.max(0, Math.min(1, v)), ux = bx - ax, uy = by - ay, vx = dx - cx, vy = dy - cy, rx = ax - cx, ry = ay - cy;
  const a = ux * ux + uy * uy, e = vx * vx + vy * vy, f = vx * rx + vy * ry; let s = 0, t = 0;
  if (e < 1e-9) s = a < 1e-9 ? 0 : k(-(ux * rx + uy * ry) / a);
  else {
    const c = ux * rx + uy * ry;
    if (a < 1e-9) t = k(f / e);
    else {
      const b = ux * vx + uy * vy, den = a * e - b * b;
      s = den > 1e-9 ? k((b * f - c * e) / den) : 0; t = (b * s + f) / e;
      if (t < 0) { t = 0; s = k(-c / a); } else if (t > 1) { t = 1; s = k((b - c) / a); }
    }
  }
  return [ax + ux * s, ay + uy * s, cx + vx * t, cy + vy * t];
}
// How the thing being fired touches obstacle o: { nx, ny, deep } pointing out of the obstacle, or null
function touching(o) {
  const r = Math.min(P.wide * 0.6, (P.tip - P.base) / 2), ux = Math.sin(tree.th), uy = Math.cos(tree.th), b = P.base + r, t = P.tip - r;
  let hit = null;
  for (const [x1, y1, x2, y2, cr] of capsules(o)) {
    const [px, py, qx, qy] = closest(tree.x + ux * b, tree.y + uy * b, tree.x + ux * t, tree.y + uy * t, x1, y1, x2, y2);
    const dx = px - qx, dy = py - qy, d = Math.hypot(dx, dy), deep = r + cr - d;
    if (deep > 0 && (!hit || deep > hit.deep)) hit = d > 1e-6 ? { nx: dx / d, ny: dy / d, deep } : { nx: 0, ny: 1, deep };
  }
  return hit;
}
const popup = { text: '', col: '#fff', t: 99 };
const say = (text, col) => { popup.text = text; popup.col = col; popup.t = 0; };
function puff(x, y, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = (0.3 + Math.random()) * speed;
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5 + Math.random() * 0.7, max: 1.2, r: 0.2 + Math.random() * 0.4, c: '#ffffff', g: 1 });
  }
}
// Runs all the time, so the sleigh keeps moving while you aim
function updateLevel(dt) {
  lvlT += dt; popup.t += dt;
  for (const o of obs) {
    o.hitT += dt;
    if (o.k === 'sleigh') { const a = lvlT * Math.PI * 2 / o.period, was = o.x; o.x = o.x0 + Math.sin(a) * o.span; o.dir = Math.cos(a) < 0 ? -1 : 1; o.vx = (o.x - was) / dt; }
  }
}
// In the air: bounce off solid things, tumble through pines, count hoops. (px, py) is where it was a step ago.
function flyThroughObstacles(px, py) {
  for (const o of obs) {
    if (o.k === 'hoop') {
      if (o.done) continue;
      const c = Math.cos(o.a), s = Math.sin(o.a), cy = o.gy + o.y;       // the hoop faces along (c, s)
      const d0 = (px - o.x) * c + (py - cy) * s, d1 = (tree.x - o.x) * c + (tree.y - cy) * s;
      if (d0 * d1 > 0 || d0 === d1) continue;
      const k = d0 / (d0 - d1), hx = px + (tree.x - px) * k - o.x, hy = py + (tree.y - py) * k - cy;
      if (Math.abs(-hx * s + hy * c) < o.r) { o.done = true; o.hitT = 0; say('THROUGH THE HOOP!', '#ffd166'); sfx.hoop(); }
      continue;
    }
    if (o.k === 'ice') continue;
    const h = o.k === 'pine' && o.done ? null : touching(o); if (!h) continue;
    const speed = Math.hypot(tree.vx, tree.vy);
    if (o.k === 'pine') {   // crashes through the branches: loses half its speed and tumbles
      o.done = true; o.hitT = 0; tree.vx *= 0.5; tree.vy *= 0.5; tree.om += (h.nx > 0 ? -1 : 1) * 6 * P.torque;
      puff(tree.x, tree.y, 18, 5); say('CLIPPED!', '#ff8fa3'); sfx.bonk(false); continue;
    }
    tree.x += h.nx * h.deep; tree.y += h.ny * h.deep;
    const ovx = o.k === 'sleigh' ? o.vx : 0, rvx = tree.vx - ovx, vn = rvx * h.nx + tree.vy * h.ny;
    if (vn >= 0) continue;
    const vt = -rvx * h.ny + tree.vy * h.nx;
    tree.vx = ovx - h.ny * vt * 0.7 - h.nx * vn * 0.4; tree.vy = h.nx * vt * 0.7 - h.ny * vn * 0.4;
    tree.om += Math.max(-7, Math.min(7, vt * 0.15)) * P.torque;
    if (o.hitT > 0.4) { puff(tree.x, tree.y, 10 + Math.min(25, speed), 5); say('BONK!', '#ff8fa3'); sfx.bonk(true); }
    o.hitT = 0;
  }
}
// Sliding or rolling along the ground into something solid: returns true if it should bounce back
function groundBump() {
  for (const o of obs) {
    if (o.k !== 'snowman') continue;
    const h = touching(o); if (!h) continue;
    tree.x += Math.sign(tree.x - o.x || 1) * h.deep;
    if (o.hitT > 0.4) { puff(tree.x, tree.y, 10, 4); sfx.bonk(true); } o.hitT = 0; return Math.sign(tree.x - o.x);
  }
  return 0;
}
const onIce = x => obs.some(o => o.k === 'ice' && x >= o.x && x <= o.x2);
// Landed upright on the ice: it glides until it stops or reaches the snow, then plants
function startSlide() { state = 'sliding'; tree.vx *= 0.42; tree.om = 0; tree.slideT = 0; }
function slide(dt, g) {
  const sl = Math.atan(groundSlope(tree.x)); tree.slideT += dt;
  const before = tree.vx; tree.vx += -g * Math.sin(sl) * 0.5 * dt; tree.vx -= Math.sign(tree.vx) * Math.min(Math.abs(tree.vx), 1.6 * dt);
  const bump = groundBump(); if (bump) tree.vx = bump * Math.abs(tree.vx) * 0.4;
  tree.x += tree.vx * Math.cos(sl) * dt; tree.upright = uprightAt(tree.x);
  tree.th += (tree.upright + Math.sin(tree.slideT * 9) * 0.05 - tree.th) * Math.min(1, dt * 8); sitOnGround();
  if (Math.random() < 0.3 && Math.abs(tree.vx) > 2) puff(trunkBaseX(), groundH(tree.x) + 0.1, 1, 1.5);
  const bx = trunkBaseX();
  if (!onIce(bx) || tree.slideT > 9 || (Math.abs(tree.vx) < 0.25 && before * tree.vx <= 0.07)) {
    snowBurst(bx, 10, 3); state = 'planted'; plant(bx, P.base, P.depth, uprightAt(bx)); sfx.plant(false);
  }
}

// ---------------------------------------------------------------------------
// The flat drawing of the obstacles (world space: y up, metres). The 3D ones are in models3d.js
// ---------------------------------------------------------------------------
function drawObstacles() {
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const o of obs) {
    const wob = o.hitT < 1 ? Math.sin(o.hitT * 30) * 0.06 * (1 - o.hitT) : 0;
    if (o.k === 'ice') {
      ctx.beginPath(); for (let x = o.x; x <= o.x2; x += 0.5) ctx.lineTo(x, groundH(x) - 0.12); ctx.lineCap = 'butt';
      ctx.strokeStyle = '#74c0fc'; ctx.lineWidth = Math.max(0.35, 9 / scale); ctx.stroke(); ctx.lineCap = 'round'; continue;
    }
    ctx.save(); ctx.translate(o.x, o.gy); ctx.rotate(wob);
    if (o.k === 'snowman') {
      const s = o.h / 2.35;
      circle(0, 0.5 * s, 0.57 * s, '#fff'); circle(0, 1.2 * s, 0.42 * s, '#fff'); circle(0, 1.75 * s, 0.3 * s, '#fff');
      shape('#e63946', () => ctx.roundRect(-0.3 * s, 1.44 * s, 0.6 * s, 0.13 * s, 0.05 * s));
      shape('#26384f', () => { ctx.rect(-0.36 * s, 1.98 * s, 0.72 * s, 0.06 * s); ctx.rect(-0.22 * s, 2.02 * s, 0.44 * s, 0.33 * s); });
      for (const e of [-1, 1]) circle(e * 0.1 * s, 1.84 * s, 0.04 * s, OUTLINE, false);
      shape('#ff8c2a', () => { ctx.moveTo(0, 1.8 * s); ctx.lineTo(-0.3 * s, 1.72 * s); ctx.lineTo(0, 1.7 * s); });
    } else if (o.k === 'pine') {
      const h = o.h; shape('#8d5524', () => ctx.rect(-0.05 * h, -0.05 * h, 0.1 * h, 0.25 * h));
      for (const [b, t, r, c] of [[0.15, 0.6, 0.32, '#1e6b48'], [0.4, 0.82, 0.25, '#26805a'], [0.62, 1, 0.17, '#319468']]) shape(c, () => { ctx.moveTo(-r * h, b * h); ctx.lineTo(0, t * h); ctx.lineTo(r * h, b * h); });
      shape('#fff', () => { ctx.moveTo(-0.07 * h, 0.84 * h); ctx.lineTo(0, h); ctx.lineTo(0.07 * h, 0.84 * h); }, false);
    } else if (o.k === 'hoop') {
      ctx.translate(0, o.y); ctx.rotate(o.a);
      const grow = o.hitT < 0.6 ? 1 + 0.25 * Math.sin(o.hitT / 0.6 * Math.PI) : 1;
      for (const [w, c, dash] of [[1.1, OUTLINE, []], [0.8, o.done ? '#52b788' : '#e63946', []], [0.8, '#fff', [1.4, 1.4]]]) {
        ctx.beginPath(); ctx.ellipse(0, 0, o.r * 0.3, o.r * grow, 0, 0, Math.PI * 2); ctx.setLineDash(dash); ctx.lineCap = 'butt'; ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke();
      }
      ctx.setLineDash([]); ctx.lineCap = 'round';
    } else if (o.k === 'sleigh') {
      ctx.translate(0, o.y); ctx.scale(SLEIGH * (o.dir || 1), SLEIGH);
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 0.14; ctx.beginPath(); ctx.moveTo(-2.3, -0.8); ctx.lineTo(0.9, -0.8); ctx.quadraticCurveTo(1.5, -0.8, 1.4, -0.2); ctx.stroke();
      shape('#e63946', () => { ctx.moveTo(-2.4, 0.9); ctx.lineTo(-2.0, -0.55); ctx.lineTo(0.8, -0.55); ctx.quadraticCurveTo(1.4, 0, 1.2, 0.4); ctx.lineTo(0, 0); ctx.lineTo(-1.4, 0); });
      circle(-1, 0.5, 0.5, '#8d5524'); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 0.06; ctx.beginPath(); ctx.moveTo(1.2, 0.2); ctx.lineTo(2.6, 0.1); ctx.stroke();
      shape('#a47148', () => ctx.ellipse(3, 0, 0.75, 0.35, 0, 0, Math.PI * 2)); circle(3.85, 0.5, 0.3, '#a47148'); circle(4.15, 0.45, 0.11, '#ff4d4d');
      ctx.strokeStyle = '#6f4a2a'; ctx.lineWidth = 0.12; ctx.beginPath();
      for (const l of [2.5, 3.4]) { const k = Math.sin(lvlT * 9 + l) * 0.3; ctx.moveTo(l, -0.2); ctx.lineTo(l + k, -0.85); }
      ctx.moveTo(3.75, 0.75); ctx.lineTo(3.6, 1.2); ctx.stroke();
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Level map, and the levels part of the HUD (HUD coordinates)
// ---------------------------------------------------------------------------
let menuPage = 'cards', mapSel = 0, mapCards = [];
function goMap(sel = lvl ? lvlIdx : nextToPlay()) { goMenu(); menuPage = 'map'; menuSel = 'levels'; mapSel = sel; }
function pickLevel(i) { if (i === 'back') goMenu('levels'); else if (DIFFS[i]) setDiff(i); else if (unlocked(i)) startLevel(i); else sfx.click(); }
function mapKey(e) {
  const go = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -4, ArrowRight: 4 }[e.key];
  if (go && mapSel + go >= 0 && mapSel + go < LEVELS.length) { mapSel += go; sfx.click(); }
  setDiff(DIFF_KEYS[+e.key - 1]);
  if (e.key === ' ' || e.key === 'Enter') pickLevel(mapSel);
  if (e.key === 'Escape' || e.key === 'm' || e.key === 'M') pickLevel('back');
}
function drawStar(x, y, r, on) {
  ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r * 0.48 : r; ctx.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); } ctx.closePath();
  ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, r * 0.22); ctx.strokeStyle = OUTLINE; ctx.stroke(); ctx.fillStyle = on ? '#ffd43b' : '#a9b8c9'; ctx.fill();
}
function drawMap() {
  ctx.fillStyle = 'rgba(29,53,87,0.45)'; ctx.fillRect(0, 0, W, H);
  textOut('LEVELS', W / 2, 56, 60, '#ffd166', 'center');
  const pw = Math.min(400, (W - 100) / 3), gap = 20, x0 = W / 2 - (pw * 3 + gap * 2) / 2, y0 = Math.max(172, H / 2 - 208), rh = 90;
  const box = (c, fill) => {
    ctx.fillStyle = 'rgba(29,53,87,0.45)'; ctx.beginPath(); ctx.roundRect(c.x + 4, c.y + 5, c.w, c.h, 18); ctx.fill();
    ctx.fillStyle = fill; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(c.x, c.y, c.w, c.h, 18); ctx.fill(); ctx.stroke();
  };
  mapCards = [{ mode: 'back', x: 24, y: 24, w: 130, h: 54 }];
  box(mapCards[0], '#fff'); ctx.fillStyle = OUTLINE; ctx.font = 'bold 22px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('◀ Back', 89, 52);
  DIFF_KEYS.forEach((k, i) => {
    const c = { mode: k, x: W / 2 - 219 + i * 148, y: 100, w: 142, h: 44 }, on = k === diffKey; mapCards.push(c); box(c, on ? DIFFS[k].col : '#b9c6d4');
    ctx.fillStyle = OUTLINE; ctx.globalAlpha = on ? 1 : 0.65; ctx.font = 'bold 20px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center'; ctx.fillText(DIFFS[k].name, c.x + c.w / 2, c.y + c.h / 2 + 1); ctx.globalAlpha = 1;
  });
  drawStar(W / 2 + 254, 121, 15, true); textOut(`${starTotal()} / ${LEVELS.length * 3}`, W / 2 + 278, 123, 24, '#fff');
  WORLDS.forEach((w, k) => {
    const x = x0 + k * (pw + gap);
    textOut(`${w.icon} ${w.name}`, x + pw / 2, y0 + 12, 24, w.col, 'center');
    for (let j = 0; j < 4; j++) {
      const i = k * 4 + j, l = LEVELS[i], open = unlocked(i), sel = i === mapSel, c = { mode: i, x, y: y0 + 40 + j * rh, w: pw, h: rh - 14 };
      mapCards.push(c); box(c, sel ? '#ffd166' : open ? '#f1f6fb' : '#b9c6d4');
      const my = c.y + c.h / 2;
      textOut(open ? `${i + 1}` : '🔒', x + 34, my + 2, open ? 32 : 24, open ? '#fff' : '#e9eef4', 'center');
      ctx.fillStyle = OUTLINE; ctx.textAlign = 'left'; ctx.font = 'bold 19px "Trebuchet MS", sans-serif'; ctx.fillText(l.name, x + 66, my - 13, pw - 120);
      if (open) for (let s = 0; s < 3; s++) drawStar(x + 78 + s * 30, my + 17, 11, s < starsFor(i));
      else { ctx.font = '15px "Trebuchet MS", sans-serif'; ctx.fillText(`Get ${STARS_TO_UNLOCK} stars on the level before`, x + 66, my + 15, pw - 120); }
      ctx.textAlign = 'center'; ctx.font = '30px sans-serif'; ctx.fillStyle = OUTLINE; ctx.globalAlpha = open ? 1 : 0.4; ctx.fillText(THINGS[l.thing].icon, x + pw - 32, my + 2); ctx.globalAlpha = 1;
    }
  });
  const l = levelAt(mapSel), y = y0 + 40 + 4 * rh + 22;
  textOut(`${THINGS[l.thing].name}  ·  ${l.target} m, give or take ${l.zone}  ·  ${diff().throws} throws  ·  ${l.tip}`, W / 2, y, 20, '#fff', 'center');
  textOut(`★ in the zone   ★★ and upright   ★★★ ${THIRD[l.third](l)}`, W / 2, y + 30, 17, '#ffd166', 'center');
  if (!isTouch) textOut('↑ ↓ ← → choose  ·  SPACE play  ·  1 2 3 difficulty  ·  Esc back', W / 2, H - 22, 15, '#fff', 'center');
}
function drawLevelHUD(flying) {
  textOut(`${lvlIdx + 1}. ${lvl.name}`, 20, 36, 32, '#ffd166');
  // trees left in this go
  for (let i = 0; i < diff().throws; i++) { ctx.globalAlpha = i < treesLeft ? 1 : 0.25; textOut(P.icon, 36 + i * 40, 80, 28, '#fff', 'center'); } ctx.globalAlpha = 1;
  textOut(`TARGET ${target} m`, 20, 122, 22, '#ffd166'); ctx.font = 'bold 22px "Trebuchet MS", sans-serif';
  textOut(diff().name, 36 + ctx.measureText(`TARGET ${target} m`).width, 123, 15, diff().col);
  drawStar(31, 153, 10, true); textOut(THIRD[lvl.third](lvl), 48, 154, 15);
  const toGo = target - tree.x;
  if (flying) textOut(Math.abs(toGo) < 0.5 ? 'ON TARGET' : `${Math.abs(toGo).toFixed(0)} m ${toGo > 0 ? 'to go' : 'past'}`, 20, 184, 18);
  if (popup.t < 1.3 && state !== 'result') {
    const k = 1 + 0.6 * Math.max(0, 1 - popup.t / 0.18); ctx.globalAlpha = Math.min(1, (1.3 - popup.t) / 0.4);
    ctx.save(); ctx.translate(W / 2, H * 0.46); ctx.scale(k, k); ctx.rotate(-0.04); textOut(popup.text, 0, 0, 48, popup.col, 'center'); ctx.restore(); ctx.globalAlpha = 1;
  }
  if ((state === 'aim' || state === 'charging') && treesLeft === diff().throws && bannerT < 3.6) {
    ctx.globalAlpha = bannerT < 3 ? 1 : (3.6 - bannerT) / 0.6; const k = 1 + 0.25 * Math.max(0, 1 - bannerT / 0.25);
    ctx.save(); ctx.translate(W / 2, H * 0.34); ctx.scale(k, k);
    textOut(`LEVEL ${lvlIdx + 1}`, 0, -62, 26, '#fff', 'center'); textOut(lvl.name.toUpperCase(), 0, 0, Math.min(72, W / 15), '#ffd166', 'center'); textOut(lvl.tip, 0, 58, 24, '#fff', 'center');
    ctx.restore(); ctx.globalAlpha = 1;
  }
}
function drawLevelResult(t, popText, y) {
  const n = result.stars, on = canMoveOn(), left = `${treesLeft} ${treesLeft > 1 ? 'throws' : 'throw'} left`, off = Math.max(0, Math.abs(result.miss) - lvl.zone), dir = result.miss < 0 ? 'short' : 'long';
  for (let i = 0; i < 3; i++) {
    const at = 0.35 + i * 0.25, k = t < at ? 0 : 1 + 0.5 * Math.max(0, 1 - (t - at) / 0.2);
    drawStar(W / 2 + (i - 1) * 110, y - (i === 1 ? 12 : 0), i < n && k ? 44 * k : 44, i < n && !!k);
  }
  y += 88;
  popText(n ? `${Math.abs(result.miss).toFixed(1)} m from the middle${result.flips ? `  ·  ${result.flips} flip${result.flips > 1 ? 's' : ''}` : ''}` : `${off.toFixed(1)} m ${dir} of the zone`, y, 24, '#fff', 0.5); y += 38;
  popText(n === 3 ? 'FULL MARKS!' : n === 2 ? `For the third star: ${THIRD[lvl.third](lvl).toLowerCase()}` : n === 1 ? (on ? 'Land it the right way up for another star' : `Land it upright to ${lvlIdx < LEVELS.length - 1 ? 'unlock the next level' : 'finish the last level'}  ·  ${treesLeft ? left : 'out of trees!'}`)
    : treesLeft ? left : 'OUT OF TREES!', y, 22, '#ffd166', 0.9); y += 44;
  if (result.unlocks) { popText(`LEVEL ${lvlIdx + 2} UNLOCKED!`, y, 28 + Math.sin(t * 8) * 1.5, '#95d5b2', 1.1); y += 44; }
  if (t > 1) promptPulse(`${PRESS} ▶ ${on ? (lvlIdx < LEVELS.length - 1 ? 'next level' : 'level map') : treesLeft ? 'throw again' : 'start the level again'}${on && !isTouch ? '     R  try again' : ''}`, y, t - 1);
}
