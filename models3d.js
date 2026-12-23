// Tree Tosser - Copyright (c) 2026 Jumoo. Licensed under the GNU AGPL v3: see LICENSE.
// The 3D models. Everything is built in code from simple shapes, so there are no model files to load.
// Units are metres and local coordinates match the physics hulls in index.html (y up, origin = centre of mass).
import * as T from './vendor/three/three.min.js';

export const NAVY = 0x1d3557;
export const BULB = [0xff4d6d, 0xffd166, 0x4dabf7, 0x80ed99, 0xf783ac];

export const mat = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.6, ...o });
export function mesh(geo, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new T.Mesh(geo, material);
  m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = shadow;
  return m;
}
const group = (...kids) => { const g = new T.Group(); if (kids.length) g.add(...kids); return g; };

// Merge coloured parts into one geometry, so a whole model is a single draw call.
// parts: [geometry, colour, x, y, z, sx, sy, sz, rx, ry, rz]
export function bake(parts) {
  const pos = [], nor = [], col = [], c = new T.Color();
  for (const [geo, color, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz)));
    const p = g.attributes.position, n = g.attributes.normal; c.set(color);
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b); }
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
  out.setAttribute('normal', new T.BufferAttribute(new Float32Array(nor), 3));
  out.setAttribute('color', new T.BufferAttribute(new Float32Array(col), 3));
  return out;
}

export function roundedBox(w, h, d, r = 0.08) {
  r = Math.min(r, w / 2.01, h / 2.01, d / 2.01);
  const x = w / 2 - r, y = h / 2 - r, s = new T.Shape(), c = Math.min(r, x, y);
  s.moveTo(-x + c, -y); s.lineTo(x - c, -y); s.quadraticCurveTo(x, -y, x, -y + c); s.lineTo(x, y - c); s.quadraticCurveTo(x, y, x - c, y);
  s.lineTo(-x + c, y); s.quadraticCurveTo(-x, y, -x, y - c); s.lineTo(-x, -y + c); s.quadraticCurveTo(-x, -y, -x + c, -y);
  const g = new T.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -d / 2 + r);
  return g;
}

function starShape(R, r) {
  const s = new T.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r : R; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k); }
  s.closePath(); return s;
}

// One layer of branches: a cone whose skirt is scalloped into drooping boughs.
// from > 0 keeps only the upper part, which is how the snow caps are made.
function boughs(y0, y1, r, { n = 9, seg = 54, droop = 0.12, from = 0, grow = 0, phase = 0, rings = 6 } = {}) {
  const pos = [], idx = [];
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) {
    const a = i / seg * Math.PI * 2, wave = Math.cos(a * n + phase), edge = (1 - j / rings) ** 2;
    let t = from + (1 - from) * j / rings;
    if (from) t += edge * wave * 0.1;                                  // ragged lower edge on the snow
    const flare = from ? 0 : edge;
    const rad = r * ((1 - t) ** 0.85) * (1 + 0.12 * wave * flare) + grow * (1 - j / rings * 0.6);
    pos.push(Math.sin(a) * rad, y0 + (y1 - y0) * t - droop * (0.5 + 0.5 * wave) * flare + grow * 0.5, Math.cos(a) * rad);
  }
  const w = seg + 1;
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = j * w + i; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  // underside, tucked up towards the trunk
  const base = pos.length / 3;
  for (let i = 0; i <= seg; i++) pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const mid = pos.length / 3; pos.push(0, y0 + (y1 - y0) * (from + 0.12), 0);
  for (let i = 0; i < seg; i++) idx.push(base + i + 1, base + i, mid);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
  // close the shading seam where the cone wraps round
  const nr = g.attributes.normal;
  for (let j = 0; j <= rings; j++) {
    const a = j * w, b = a + seg, v = new T.Vector3(nr.getX(a) + nr.getX(b), nr.getY(a) + nr.getY(b), nr.getZ(a) + nr.getZ(b)).normalize();
    nr.setXYZ(a, v.x, v.y, v.z); nr.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

// ---------------------------------------------------------------------------
// Faces: eyes that follow the flight, and a mouth for each mood
// ---------------------------------------------------------------------------
const white = mat(0xffffff, { roughness: 0.25 }), ink = mat(NAVY, { roughness: 0.25 }), mouthMat = mat(0x7a1f2b, { roughness: 0.4 });
const ball = new T.SphereGeometry(1, 20, 14);
const bar = (len, r) => new T.CylinderGeometry(r, r, len, 8);
function makeFace({ ex, ey, ez, er, my, mz, mw }) {
  const root = group(), eyes = group(), crossed = group(), happy = group(), fly = group(), sad = group(), pupils = [];
  for (const s of [-1, 1]) {
    const e = mesh(ball, white, s * ex, ey, ez, false); e.scale.set(er, er * 1.1, er * 0.6); eyes.add(e);
    const p = mesh(ball, ink, 0, 0, 0, false); p.scale.set(er * 0.5, er * 0.55, er * 0.25); eyes.add(p); pupils.push([p, s]);
    const glint = mesh(ball, white, 0, 0, 0, false); glint.scale.setScalar(er * 0.15); eyes.add(glint); pupils.push([glint, s, 1]);
    const brow = mesh(bar(er * 1.9, er * 0.17), ink, s * ex * 1.1, ey + er * 1.35, ez + er * 0.45, false); brow.rotation.z = Math.PI / 2 + s * 0.35; fly.add(brow);
    for (const k of [-1, 1]) { const b = mesh(bar(er * 1.9, er * 0.2), ink, s * ex, ey, ez + er * 0.5, false); b.rotation.z = k * Math.PI / 4; crossed.add(b); }
  }
  const smile = mesh(new T.TorusGeometry(mw, mw * 0.2, 8, 18, Math.PI * 0.8), ink, 0, my + mw * 0.5, mz, false); smile.rotation.z = Math.PI * 1.1; happy.add(smile);
  const frown = mesh(new T.TorusGeometry(mw * 0.8, mw * 0.2, 8, 18, Math.PI * 0.8), ink, 0, my - mw * 0.6, mz, false); frown.rotation.z = Math.PI * 0.1; sad.add(frown);
  const shout = mesh(ball, mouthMat, 0, my, mz, false); fly.add(shout);
  root.add(eyes, crossed, happy, fly, sad);
  root.userData.set = (mood, lx, ly) => {
    const crash = mood === 'crash';
    eyes.visible = !crash; crossed.visible = sad.visible = crash; happy.visible = mood === 'happy'; fly.visible = mood === 'fly' || mood === 'aim';
    shout.scale.set(mw * 0.65, mw * (mood === 'aim' ? 0.3 : 0.75), mw * 0.35);
    for (const [p, s, g] of pupils) p.position.set(s * ex + lx * er * 0.38 + (g ? er * 0.17 : 0), ey + ly * er * 0.38 + (g ? er * 0.2 : 0), ez + er * (g ? 0.72 : 0.5));
  };
  return root;
}

// ---------------------------------------------------------------------------
// Things to fire
// ---------------------------------------------------------------------------
const GREENS = [0x1f8a43, 0x2fa857, 0x46c06d];
const HERO = [0x22a648, 0x37c25c, 0x5bd878];   // the tree you fire is brighter than the ones in the woods
const TIERS = [[-1.0, 0.25, 0.95], [-0.35, 0.95, 0.75], [0.35, 1.62, 0.52]];
function makeTree() {
  const g = group();
  g.add(mesh(new T.CylinderGeometry(0.14, 0.19, 0.75, 14), mat(0x8d5524, { roughness: 0.9 }), 0, -1.075, 0));
  const snow = mat(0xffffff, { roughness: 0.5 });
  TIERS.forEach(([b, t, r], i) => {
    g.add(mesh(boughs(b, t, r, { phase: i * 2 }), mat(HERO[i], { roughness: 0.6, emissive: HERO[i], emissiveIntensity: 0.28 })));
    if (i === 2) g.add(mesh(boughs(b, t, r, { from: 0.55, grow: 0.025, n: 5, phase: i }), snow));
  });
  // little dollops of snow resting on the boughs
  for (const [b, , r, n, o] of [[-1.0, 0, 0.95, 9, 0], [-0.35, 0, 0.75, 9, 2]]) for (let i = 0; i < n; i += 2) {
    const a = (i * 2 * Math.PI - o) / n, d = mesh(ball, snow, Math.sin(a) * r * 0.9, b + 0.02, Math.cos(a) * r * 0.9, false);
    d.scale.set(0.15, 0.06, 0.15); g.add(d);
  }
  // baubles all the way round, on the edge of each tier
  const lights = [];
  TIERS.forEach(([b, t, r], i) => {
    const n = [10, 8, 5][i];
    for (let k = 0; k < n; k++) {
      const a = (k + (i % 2) * 0.5) / n * Math.PI * 2 + 0.3, up = 0.16 + (k % 2) * 0.16, rr = r * (1 - up) ** 0.85 + 0.03, c = BULB[(k + i * 2) % 5];
      if (i === 1 && Math.cos(a) > 0.75) continue;          // leave room for the face
      const m = mat(c, { roughness: 0.18, metalness: 0.25, emissive: c, emissiveIntensity: 0 });
      const s = mesh(ball, m, Math.sin(a) * rr, b + (t - b) * up, Math.cos(a) * rr); s.scale.setScalar(0.095); g.add(s); lights.push(m);
    }
  });
  const gold = mat(0xffc928, { roughness: 0.3, metalness: 0.35, emissive: 0xffa800, emissiveIntensity: 0.25 });
  const star = new T.ExtrudeGeometry(starShape(0.24, 0.115), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelSegments: 3 }); star.translate(0, 0, -0.025);
  g.add(mesh(star, gold, 0, 1.68, 0));
  const face = makeFace({ ex: 0.2, ey: 0.1, ez: 0.5, er: 0.155, my: -0.17, mz: 0.68, mw: 0.15 }); g.add(face);
  g.userData = { face, lights, gold };
  return g;
}
function makeRocket() {
  const tree = makeTree(), g = group(tree), b = -1.45, red = mat(0xe63946, { roughness: 0.35 });
  const fin = new T.Shape(); fin.moveTo(0.12, b + 0.5); fin.lineTo(0.6, b - 0.02); fin.lineTo(0.6, b - 0.16); fin.lineTo(0.12, b + 0.04);
  const fg = new T.ExtrudeGeometry(fin, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 }); fg.translate(0, 0, -0.025);
  for (let i = 0; i < 4; i++) { const f = mesh(fg, red); f.rotation.y = i * Math.PI / 2 + 0.4; g.add(f); }
  const steel = mat(0xc4ccd4, { roughness: 0.25, metalness: 0.7, side: T.DoubleSide });
  g.add(mesh(new T.CylinderGeometry(0.2, 0.2, 0.34, 20), red, 0, b + 0.26, 0), mesh(new T.CylinderGeometry(0.17, 0.29, 0.3, 20, 1, true), steel, 0, b - 0.04, 0));
  const flame = group(), fire = (c, r, h) => { const k = new T.ConeGeometry(r, h, 16); k.translate(0, h / 2, 0); k.rotateX(Math.PI); return mesh(k, new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }), 0, b - 0.12, 0, false); };
  flame.add(fire(0xff5a1f, 0.26, 1.5), fire(0xffd166, 0.16, 1.0)); flame.children[1].renderOrder = 1;
  g.add(flame);
  g.userData = { ...tree.userData, flame };
  return g;
}
function makeSprout() {
  const g = group(), leaf = [0x8cc152, 0x6aa53c, 0xa8d96c];
  g.add(mesh(new T.CylinderGeometry(0.09, 0.12, 0.24, 12), mat(0xdde5b6), 0, -0.45, 0), mesh(ball, mat(leaf[1], { roughness: 0.5 }), 0, 0.02, 0));
  g.children[1].scale.setScalar(0.4); g.children[1].receiveShadow = false;
  // overlapping cupped leaves
  const cup = new T.SphereGeometry(0.42, 18, 12, 0, Math.PI * 0.75, 0.35, 1.9);
  for (let i = 0; i < 5; i++) {
    const m = mesh(cup, mat(leaf[i % 3], { roughness: 0.45, side: T.DoubleSide }), 0, 0.02, 0);
    m.rotation.set(0.12, i * Math.PI * 0.4 + 1.1, 0.1); m.scale.setScalar(1 + (i % 2) * 0.05); m.castShadow = m.receiveShadow = false; g.add(m);
  }
  const face = makeFace({ ex: 0.13, ey: 0.08, ez: 0.4, er: 0.095, my: -0.09, mz: 0.43, mw: 0.08 }); g.add(face);
  g.userData = { face, lights: [] };
  return g;
}
function makeWreath() {
  const g = group(), R = 0.56, needles = [], cone = new T.ConeGeometry(0.075, 0.26, 5);
  for (let i = 0; i < 210; i++) {   // a bushy ring of needles
    const a = i * 2.39996, b = i * 1.7, cr = Math.cos(b), sr = Math.sin(b), q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(Math.cos(a) * cr - Math.sin(a) * 0.7, Math.sin(a) * cr + Math.cos(a) * 0.7, sr).normalize());
    const e = new T.Euler().setFromQuaternion(q);
    needles.push([cone, GREENS[i % 3], Math.cos(a) * (R + cr * 0.13), Math.sin(a) * (R + cr * 0.13), sr * 0.13, 1, 1, 1, e.x, e.y, e.z]);
  }
  g.add(mesh(new T.TorusGeometry(R, 0.15, 10, 36), mat(GREENS[0])), mesh(bake(needles), mat(0xffffff, { vertexColors: true, roughness: 0.75 })));
  const lights = [], red = mat(0xe63946, { roughness: 0.35 });
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + 0.35, c = BULB[i % 5], m = mat(c, { roughness: 0.18, metalness: 0.25, emissive: c, emissiveIntensity: 0 });
    if (Math.sin(a) > 0.9) continue;
    const s = mesh(ball, m, Math.cos(a) * R, Math.sin(a) * R, 0.2); s.scale.setScalar(0.08); g.add(s); lights.push(m);
  }
  for (const s of [-1, 1]) {   // bow
    const loop = mesh(ball, red, s * 0.17, -R, 0.24); loop.scale.set(0.18, 0.13, 0.08); loop.rotation.z = s * 0.35; g.add(loop);
    const tail = mesh(roundedBox(0.1, 0.34, 0.05, 0.02), red, s * 0.11, -R - 0.17, 0.22); tail.rotation.z = s * 0.35; g.add(tail);
  }
  // the stick that goes in the snow, so you can see which way up it has to land
  const wood = mat(0x8d5524, { roughness: 0.9 }), point = new T.ConeGeometry(0.095, 0.24, 12); point.rotateX(Math.PI);
  const stick = group(mesh(new T.CylinderGeometry(0.085, 0.095, 0.74, 12), wood, 0, -0.89, 0), mesh(point, wood, 0, -1.38, 0)); g.add(stick);
  const knot = mesh(ball, mat(0xc1121f, { roughness: 0.35 }), 0, -R, 0.28); knot.scale.setScalar(0.085); g.add(knot);
  const face = makeFace({ ex: 0.11, ey: R + 0.02, ez: 0.24, er: 0.09, my: R - 0.13, mz: 0.27, mw: 0.06 }); g.add(face);
  g.userData = { face, lights, stick };
  return g;
}
function makeSanta() {
  const g = group(), vinyl = c => mat(c, { roughness: 0.22, emissive: c, emissiveIntensity: 0 });
  const red = vinyl(0xe63946), wht = vinyl(0xffffff), blk = mat(0x22262b, { roughness: 0.3 }), skin = vinyl(0xffd6a5), gold = mat(0xffd166, { roughness: 0.25, metalness: 0.4 });
  const put = (m, x, y, z, sx, sy = sx, sz = sx) => { const o = mesh(ball, m, x, y, z); o.scale.set(sx, sy, sz); g.add(o); return o; };
  put(red, 0, 0.02, 0, 0.6, 0.6, 0.52);
  for (const s of [-1, 1]) { put(red, s * 0.2, -0.65, 0, 0.23, 0.32, 0.23); put(blk, s * 0.21, -1.0, 0.07, 0.2, 0.13, 0.27); }
  g.add(mesh(new T.CylinderGeometry(0.595, 0.585, 0.15, 32), blk, 0, -0.1, 0)); g.children.at(-1).scale.z = 0.88;
  g.add(mesh(roundedBox(0.24, 0.22, 0.08, 0.04), gold, 0, -0.1, 0.52));
  for (const y of [0.12, 0.3]) put(wht, 0, y, 0.5 - (y - 0.1) * 0.35, 0.055);
  put(skin, 0, 0.74, 0, 0.32); put(wht, 0, 0.55, 0.12, 0.31, 0.3, 0.25); put(skin, 0, 0.7, 0.33, 0.06);
  for (const s of [-1, 1]) { const t = put(wht, s * 0.09, 0.635, 0.35, 0.12, 0.05, 0.06); t.rotation.z = s * -0.25; }
  const brim = mesh(new T.TorusGeometry(0.27, 0.075, 12, 28), wht, 0, 0.93, 0); brim.rotation.x = Math.PI / 2; g.add(brim);
  const hat = mesh(new T.ConeGeometry(0.27, 0.42, 24), red, 0.07, 1.1, 0); hat.rotation.z = -0.4; g.add(hat); put(wht, 0.17, 1.28, 0, 0.09);
  const arms = [-1, 1].map(s => {
    const a = group(), sl = mesh(ball, red, 0, -0.34, 0); sl.scale.set(0.15, 0.42, 0.15);
    const cuff = mesh(ball, wht, 0, -0.66, 0); cuff.scale.set(0.15, 0.08, 0.15); const mit = mesh(ball, blk, 0, -0.77, 0); mit.scale.setScalar(0.13);
    a.add(sl, cuff, mit); a.position.set(s * 0.45, 0.36, 0); a.userData.s = s; g.add(a); return a;
  });
  const face = makeFace({ ex: 0.11, ey: 0.79, ez: 0.27, er: 0.075, my: 0.55, mz: 0.37, mw: 0.07 }); g.add(face);
  g.userData = { face, lights: [], arms, vinyl: [red, wht, skin] };
  return g;
}
// All hat, nose and beard. A gonk's eyes are hidden, so the mouth and the floppy hat show the mood.
function makeGonk() {
  const g = group(), felt = c => mat(c, { roughness: 0.9, emissive: c, emissiveIntensity: 0.12 });
  const red = felt(0xe63946), green = felt(0x2d8a4e), wht = felt(0xffffff), boot = mat(0x5c4033, { roughness: 0.7 }), skin = mat(0xf4a988, { roughness: 0.5 });
  const put = (to, m, x, y, z, sx, sy = sx, sz = sx) => { const o = mesh(ball, m, x, y, z); o.scale.set(sx, sy, sz); to.add(o); return o; };
  // a squat sack of a body, heavy at the bottom
  const sack = [[0, -0.88], [0.38, -0.87], [0.47, -0.83], [0.53, -0.74], [0.56, -0.62], [0.56, -0.48], [0.54, -0.25], [0.51, -0.02], [0.47, 0.16], [0.42, 0.32], [0, 0.36]].map(([x, y]) => new T.Vector2(x, y));
  g.add(mesh(new T.LatheGeometry(sack, 36), green));
  for (const s of [-1, 1]) put(g, boot, s * 0.25, -0.84, 0.3, 0.21, 0.12, 0.27);
  // beard: overlapping locks that narrow to a point, and a moustache either side of the nose
  for (const [y, n, w, len] of [[-0.42, 1, 0.17, 0.34], [-0.25, 3, 0.16, 0.34], [-0.05, 5, 0.15, 0.32]]) for (let i = 0; i < n; i++) {
    const k = i - (n - 1) / 2, a = k * 0.36; put(g, wht, Math.sin(a) * 0.5, y + Math.abs(k) * 0.05, Math.cos(a) * 0.5, w, len, 0.11).rotation.set(0, a, k * 0.12);
  }
  for (const s of [-1, 1]) put(g, wht, s * 0.17, 0.06, 0.6, 0.19, 0.085, 0.09).rotation.z = s * -0.3;
  put(g, skin, 0, 0.17, 0.64, 0.17, 0.155, 0.16);
  const arms = [-1, 1].map(s => {
    const a = group(); put(a, green, 0, -0.24, 0, 0.12, 0.32, 0.12); put(a, wht, 0, -0.47, 0, 0.125, 0.06, 0.125); put(a, red, 0, -0.57, 0, 0.12);
    a.position.set(s * 0.44, 0.05, 0); a.userData.s = s; g.add(a); return a;
  });
  // hat: a chain of tapering pieces, each hinged on the one below so it can flop
  const brim = mesh(new T.TorusGeometry(0.47, 0.1, 12, 36), wht, 0, 0.3, 0); brim.rotation.x = Math.PI / 2; g.add(brim);
  const N = 6, h = 0.175, R = i => 0.5 * (1 - i / N) ** 0.8 + 0.05, joints = [];
  let at = g;
  for (let i = 0; i < N; i++) {
    const j = group(); j.position.y = i ? h : 0.32; at.add(j); at = j; joints.push(j);
    const cloth = i % 2 ? wht : red;
    j.add(mesh(new T.CylinderGeometry(R(i + 1), R(i), h, 28), cloth, 0, h / 2, 0)); put(j, cloth, 0, 0, 0, R(i), R(i) * 0.3, R(i));
  }
  put(at, wht, 0, h + 0.05, 0, 0.12);
  // mouths, tucked under the moustache
  const face = group(), arc = turn => { const m = mesh(new T.TorusGeometry(0.1, 0.022, 8, 18, Math.PI * 0.8), ink, 0, -0.1, 0.65, false); m.rotation.z = Math.PI * turn; return m; };
  const smile = arc(1.1), frown = arc(0.1), shout = mesh(ball, mouthMat, 0, -0.12, 0.61, false); frown.position.y = -0.2;
  face.add(smile, frown, shout); g.add(face);
  let flop = 0;
  face.userData.set = (mood, lx) => {
    smile.visible = mood === 'happy'; frown.visible = mood === 'crash'; shout.visible = !smile.visible && !frown.visible;
    shout.scale.set(0.08, mood === 'aim' ? 0.035 : 0.1, 0.05);
    flop += ((mood === 'fly' ? lx * 1.3 : mood === 'crash' ? -1.9 : -0.3) - flop) * 0.12;   // trails behind in flight, droops after a crash
    joints.forEach((j, i) => { j.rotation.z = flop * i / 15; });
  };
  g.userData = { face, lights: [], arms };
  return g;
}
export function makeThings() {
  const spruce = makeTree(); spruce.scale.setScalar(1.8);
  return { tree: makeTree(), sprout: makeSprout(), spruce: group(spruce), wreath: makeWreath(), santa: makeSanta(), gonk: makeGonk(), rocket: makeRocket() };
}

// ---------------------------------------------------------------------------
// The netting machine
// ---------------------------------------------------------------------------
export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function makeCannon() {
  const g = group(), red = mat(0xd62232, { roughness: 0.3 }), dark = mat(0x9d0208, { roughness: 0.6, side: T.DoubleSide }), rubber = mat(0x2b3036, { roughness: 0.85 });
  const steel = mat(0xcfd6dd, { roughness: 0.28, metalness: 0.55 }), grey = mat(0x56606b, { roughness: 0.4, metalness: 0.4 }), white = mat(0xffffff, { roughness: 0.5 });
  // chassis
  g.add(mesh(roundedBox(3.7, 0.5, 1.5, 0.14), red, -0.2, 1.07, 0), mesh(roundedBox(3.78, 0.1, 1.56, 0.04), white, -0.2, 0.86, 0));
  const sign = canvasTexture(512, 64, (c, w, h) => {
    c.fillStyle = '#ffd166'; c.beginPath(); c.roundRect(2, 2, w - 4, h - 4, 18); c.fill(); c.lineWidth = 5; c.strokeStyle = '#1d3557'; c.stroke();
    c.fillStyle = '#1d3557'; c.font = '900 42px "Trebuchet MS", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('NET-O-MATIC', w / 2, h / 2 + 3);
  });
  g.add(mesh(new T.PlaneGeometry(2.5, 0.32), new T.MeshStandardMaterial({ map: sign, transparent: true, roughness: 0.5 }), -0.25, 1.1, 0.765, false));
  // wheels
  const wheels = [], tyre = new T.TorusGeometry(0.35, 0.15, 14, 30), hub = new T.CylinderGeometry(0.27, 0.27, 0.14, 24); hub.rotateX(Math.PI / 2);
  for (const x of [-1.4, 1.0]) for (const z of [-0.82, 0.82]) {
    const w = group(mesh(tyre, rubber), mesh(hub, steel)); w.children[0].scale.z = 1.25;
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4, b = mesh(ball, red, Math.cos(a) * 0.17, Math.sin(a) * 0.17, Math.sign(z) * 0.07, false); b.scale.setScalar(0.04); w.add(b); }
    w.position.set(x, 0.5, z); g.add(w); wheels.push(w);
  }
  // headlamp
  const lamp = mat(0xffd166, { roughness: 0.2, emissive: 0xffe08a, emissiveIntensity: 0.2 });
  for (const z of [-0.45, 0.45]) { const l = mesh(ball, lamp, 1.66, 1.1, z); l.scale.set(0.1, 0.15, 0.15); g.add(l); }
  // A-frame either side of the barrel
  const arm = new T.Shape(); arm.moveTo(-0.55, 1.25); arm.lineTo(0.55, 1.25); arm.lineTo(0.17, 2.55); arm.quadraticCurveTo(0, 2.7, -0.17, 2.55);
  const ag = new T.ExtrudeGeometry(arm, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
  for (const z of [-0.65, 0.57]) g.add(mesh(ag, grey, 0, 0, z));
  const bolt = new T.CylinderGeometry(0.13, 0.13, 1.5, 18); bolt.rotateX(Math.PI / 2); g.add(mesh(bolt, mat(0xffd166, { roughness: 0.3, metalness: 0.4 }), 0, 2.4, 0));
  // barrel, along +x, pivoting about (0, 2.4)
  const barrel = group(); barrel.position.y = 2.4; g.add(barrel);
  const net = canvasTexture(128, 128, (c, w) => { c.fillStyle = '#b9c4ce'; c.fillRect(0, 0, w, w); c.strokeStyle = '#fff'; c.lineWidth = 12; c.beginPath(); for (const k of [-w, 0, w]) { c.moveTo(k, 0); c.lineTo(k + w, w); c.moveTo(k + w, 0); c.lineTo(k, w); } c.stroke(); });
  net.wrapS = net.wrapT = T.RepeatWrapping; net.repeat.set(9, 7);
  const lie = geo => { geo.rotateZ(-Math.PI / 2); return geo; };   // y axis -> x axis
  barrel.add(mesh(lie(new T.CylinderGeometry(0.46, 0.46, 2.25, 36, 1, true)), new T.MeshStandardMaterial({ map: net, roughness: 0.45, side: T.DoubleSide }), 0.625, 0, 0));
  barrel.add(mesh(lie(new T.CylinderGeometry(0.46, 1.0, 1.4, 40, 1, true)), mat(0xe63946, { roughness: 0.3, side: T.DoubleSide }), -1.2, 0, 0));
  const hoop = (r, tube, x, m) => { const o = mesh(new T.TorusGeometry(r, tube, 12, 40), m, x, 0, 0); o.rotation.y = Math.PI / 2; barrel.add(o); return o; };
  hoop(1.0, 0.1, -1.9, dark); hoop(0.48, 0.07, -0.5, steel); hoop(0.48, 0.07, 0.62, steel);
  const muzzle = hoop(0.5, 0.13, 1.75, red);
  // white stripe round the funnel
  barrel.add(mesh(lie(new T.CylinderGeometry(0.745, 0.855, 0.27, 40, 1, true)), white, -1.4, 0, 0));
  g.userData = { barrel, wheels, lamp, muzzle };
  return g;
}

// ---------------------------------------------------------------------------
// Scenery
// ---------------------------------------------------------------------------
const lowBall = new T.SphereGeometry(1, 12, 8);
export function pineGeo(detail = 1) {
  const seg = detail ? 14 : 8, o = { n: 7, seg: detail ? 28 : 14, rings: detail ? 3 : 2, droop: 0.05 }, parts = [[new T.CylinderGeometry(0.06, 0.09, 0.3, 7), 0x7a4a22, 0, 0.1, 0]];
  [[0.18, 0.62, 0.34, 0x1e6b48], [0.42, 0.84, 0.26, 0x26805a], [0.65, 1.06, 0.175, 0x319468]].forEach(([b, t, r, c], i) => {
    parts.push([boughs(b, t, r, { ...o, phase: i }), c]);
    parts.push([boughs(b, t, r, { ...o, from: i === 2 ? 0.35 : 0.55, grow: 0.012, phase: i + 1 }), 0xffffff]);
  });
  return bake(parts);
}
export const snowmanGeo = () => bake([
  [lowBall, 0xffffff, 0, 0.5, 0, 0.6, 0.55, 0.6], [lowBall, 0xffffff, 0, 1.2, 0, 0.43], [lowBall, 0xffffff, 0, 1.75, 0, 0.3],
  [new T.ConeGeometry(0.055, 0.34, 8), 0xff8c2a, 0, 1.75, 0.42, 1, 1, 1, Math.PI / 2],
  ...[-1, 1].map(s => [lowBall, NAVY, s * 0.1, 1.84, 0.27, 0.042]), ...[1.05, 1.22, 1.38].map(y => [lowBall, NAVY, 0, y, 0.43 - Math.abs(y - 1.2) * 0.25, 0.045]),
  [new T.TorusGeometry(0.27, 0.075, 8, 20), 0xe63946, 0, 1.52, 0, 1, 1, 1, Math.PI / 2], [roundedBox(0.13, 0.42, 0.07, 0.03), 0xe63946, 0.16, 1.32, 0.38, 1, 1, 1, -0.1, 0, 0.15],
  [new T.CylinderGeometry(0.36, 0.36, 0.05, 18), 0x26384f, 0, 2.0, 0], [new T.CylinderGeometry(0.22, 0.24, 0.34, 18), 0x26384f, 0, 2.18, 0], [new T.CylinderGeometry(0.245, 0.245, 0.08, 18), 0xe63946, 0, 2.07, 0],
  ...[-1, 1].map(s => [bar(0.75, 0.03), 0x7a4a22, s * 0.68, 1.38, 0, 1, 1, 1, 0, 0, s * -1.05]),
]);
export function giftGeo(a, b) {
  return bake([[roundedBox(1, 0.85, 1, 0.05), a, 0, 0.42, 0], [roundedBox(1.08, 0.2, 1.08, 0.04), a, 0, 0.86, 0],
    [roundedBox(0.2, 1.0, 1.1, 0.02), b, 0, 0.48, 0], [roundedBox(1.1, 1.0, 0.2, 0.02), b, 0, 0.48, 0],
    ...[-1, 1].map(s => [new T.TorusGeometry(0.16, 0.055, 8, 16), b, s * 0.17, 1.1, 0, 1, 1, 1, 0, 0.5, 0]), [lowBall, b, 0, 1.0, 0, 0.09]]);
}
export function candyGeo() {
  const parts = [], r = 0.13, n = 9;   // red and white rings up the stick, then round the hook
  for (let i = 0; i < n; i++) parts.push([new T.CylinderGeometry(r, r, 0.2, 12), i % 2 ? 0xffffff : 0xe63946, 0, i * 0.2, 0]);
  for (let i = 0; i < 7; i++) parts.push([new T.TorusGeometry(0.33, r, 10, 4, Math.PI / 7), i % 2 ? 0xe63946 : 0xffffff, 0.33, (n - 1) * 0.2 + 0.1, 0, 1, 1, 1, 0, 0, Math.PI - (i + 1) * Math.PI / 7]);
  parts.push([lowBall, 0xe63946, 0.66, (n - 1) * 0.2 + 0.1, 0, r, r * 0.6, r]);
  return bake(parts);
}
export function makeCabin() {
  const log = new T.CylinderGeometry(0.2, 0.2, 5, 10), endLog = new T.CylinderGeometry(0.2, 0.2, 4, 10), wood = [0x9c6236, 0x8a552d], parts = [];
  for (let i = 0; i < 7; i++) {
    for (const z of [-1.8, 1.8]) parts.push([log, wood[i % 2], 0, 0.2 + i * 0.36, z, 1, 1, 1, 0, 0, Math.PI / 2]);
    for (const x of [-2.2, 2.2]) parts.push([endLog, wood[(i + 1) % 2], x, 0.36 + i * 0.36, 0, 1, 1, 1, Math.PI / 2]);
  }
  parts.push([roundedBox(4.3, 2.6, 3.5, 0.02), 0x6d4122, 0, 1.3, 0]);
  const gable = new T.Shape(); gable.moveTo(-1.9, 0); gable.lineTo(1.9, 0); gable.lineTo(0, 1.75);
  const gg = new T.ExtrudeGeometry(gable, { depth: 4.4, bevelEnabled: false }); gg.translate(0, 0, -2.2); parts.push([gg, wood[0], 0, 2.55, 0, 1, 1, 1, 0, Math.PI / 2]);
  for (const s of [-1, 1]) {
    parts.push([roundedBox(5.6, 0.14, 3.1, 0.05), 0x5b3a20, 0, 3.4, s * 1.15, 1, 1, 1, s * 0.75]);
    parts.push([roundedBox(5.7, 0.34, 3.15, 0.16), 0xffffff, 0, 3.6, s * 1.17, 1, 1, 1, s * 0.75]);
  }
  parts.push([roundedBox(0.7, 1.7, 0.7, 0.05), 0xb5523b, 1.4, 4.3, -0.6], [roundedBox(0.9, 0.25, 0.9, 0.1), 0xffffff, 1.4, 5.2, -0.6]);
  parts.push([roundedBox(1.0, 1.75, 0.16, 0.05), 0xc1121f, 0, 0.95, 2.0], [lowBall, 0xffd166, 0.33, 0.95, 2.12, 0.07], [new T.TorusGeometry(0.24, 0.08, 8, 20), 0x2fa857, 0, 1.35, 2.12]);
  for (const s of [-1, 1]) parts.push([roundedBox(0.98, 0.98, 0.12, 0.04), 0xffffff, s * 1.35, 1.35, 2.0]);
  const g = group(mesh(bake(parts), mat(0xffffff, { vertexColors: true, roughness: 0.8 })));
  const glass = mat(0xffe3a0, { roughness: 0.2, emissive: 0xff9d2e, emissiveIntensity: 0.25 });
  for (const s of [-1, 1]) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(mesh(new T.PlaneGeometry(0.36, 0.36), glass, s * 1.35 + a * 0.2, 1.35 + b * 0.2, 2.07, false));
  g.userData = { glass };
  return g;
}
export function cloudGeo(seed) {
  const parts = [], puff = new T.IcosahedronGeometry(1, 3), n = 6;
  puff.setAttribute('normal', puff.attributes.position.clone());
  for (let i = 0; i < n; i++) { const t = i / (n - 1) * 2 - 1, r = 1.5 - Math.abs(t) * 0.75 + Math.sin(seed * 3 + i * 2.1) * 0.25; parts.push([puff, 0xffffff, t * 3, r * 0.55, Math.sin(i * 2.7 + seed) * 0.6, r, r * 0.85, r]); }
  return bake(parts);
}

// ---------------------------------------------------------------------------
// Level obstacles. Sizes match the capsules in levels.js
// ---------------------------------------------------------------------------
const painted = (parts, o = {}) => mesh(bake(parts), mat(0xffffff, { vertexColors: true, roughness: 0.7, ...o }));
export function makeObstacle(o) {
  const g = group();
  if (o.k === 'snowman') { const m = mesh(snowmanGeo(), mat(0xffffff, { vertexColors: true, roughness: 0.7 })); m.scale.setScalar(o.h / 2.35); m.rotation.y = -0.5; g.add(m); }
  if (o.k === 'pine') {
    const m = mesh(pineGeo(1), mat(0xffffff, { vertexColors: true, roughness: 0.75, emissive: 0x2fa857, emissiveIntensity: 0.12 })); m.scale.setScalar(o.h); m.position.y = -0.2; g.add(m);
    const lights = [];   // fairy lights, so it stands out from the woods behind
    for (let i = 0; i < 26; i++) {
      const t = i / 25, a = i * 1.9, r = (0.3 * (1 - t) + 0.02) * o.h, c = BULB[i % 5], l = mat(c, { roughness: 0.2, emissive: c, emissiveIntensity: 0.3 });
      const b = mesh(ball, l, Math.sin(a) * r, (0.24 + t * 0.72) * o.h, Math.cos(a) * r, false); b.scale.setScalar(0.017 * o.h); g.add(b); lights.push(l);
    }
    g.userData.lights = lights;
  }
  if (o.k === 'hoop') {
    const parts = [], n = 16;
    for (let i = 0; i < n; i++) parts.push([new T.TorusGeometry(o.r, 0.62, 12, 5, Math.PI * 2 / n), i % 2 ? 0xffffff : 0xe63946, 0, 0, 0, 1, 1, 1, 0, 0, i * Math.PI * 2 / n]);
    const ring = painted(parts, { roughness: 0.35, emissive: 0xffffff, emissiveIntensity: 0.05 }); ring.rotation.y = Math.PI / 2 - 0.45;   // turned a little, so you can see it is a hoop
    const tilt = group(ring); tilt.rotation.z = o.a; g.add(tilt); g.userData.ring = ring;
  }
  if (o.k === 'sleigh') {
    const red = 0xd62232, gold = 0xffc928, fur = 0xa06a3c, dark = 0x5f3d22, box = (w, h, d, c, x, y, z = 0, rz = 0) => [roundedBox(w, h, d, 0.08), c, x, y, z, 1, 1, 1, 0, 0, rz];
    const parts = [box(3.1, 0.3, 1.5, red, -0.8, -0.4), box(0.25, 1.5, 1.5, red, -2.25, 0.3, 0, 0.15), box(0.25, 0.9, 1.5, red, 0.75, 0, 0, -0.35)];
    for (const z of [-0.72, 0.72]) parts.push(box(2.9, 0.75, 0.14, red, -0.8, 0, z), box(2.9, 0.12, 0.2, gold, -0.8, 0.4, z), box(3.5, 0.12, 0.14, gold, -0.6, -0.9, z), box(0.12, 0.5, 0.1, gold, -1.7, -0.7, z), box(0.12, 0.5, 0.1, gold, 0.1, -0.7, z), [new T.TorusGeometry(0.42, 0.07, 8, 14, Math.PI * 0.8), gold, 1.12, -0.48, z, 1, 1, 1, 0, 0, -Math.PI / 2]);
    parts.push([ball, 0x8a5a33, -1.3, 0.45, 0, 0.75, 0.7, 0.6], [ball, 0x8a5a33, -1.15, 1.15, 0, 0.2]);                 // sack of presents
    parts.push([ball, fur, 3, 0, 0, 0.8, 0.4, 0.36], [ball, fur, 3.62, 0.42, 0, 0.24, 0.42, 0.22], [ball, fur, 3.9, 0.72, 0, 0.36, 0.23, 0.22], [ball, 0xffffff, 2.2, 0.15, 0, 0.16]);
    for (const z of [-1, 1]) parts.push([bar(0.7, 0.05), dark, 3.65, 1.15, z * 0.2, 1, 1, 1, z * 0.35, 0, 0.3], [bar(0.35, 0.04), dark, 3.72, 1.3, z * 0.3, 1, 1, 1, z * 0.35, 0, -0.8], [ball, NAVY, 4.0, 0.82, z * 0.19, 0.05], [bar(2.2, 0.03), gold, 1.9, 0.1, z * 0.34, 1, 1, 1, 0, 0, Math.PI / 2]);
    const sled = group(painted(parts)), nose = mesh(ball, mat(0xff3b3b, { roughness: 0.2, emissive: 0xff2020, emissiveIntensity: 1.2 }), 4.26, 0.7, 0, false); nose.scale.setScalar(0.13); sled.add(nose);
    const legs = [2.5, 2.65, 3.35, 3.5].map((x, i) => { const l = group(mesh(bar(0.8, 0.07), mat(dark), 0, -0.4, 0)); l.position.set(x, -0.2, i % 2 ? 0.2 : -0.2); sled.add(l); return l; });
    g.add(sled); g.userData = { sled, legs };
  }
  return g;
}

// The target: a fat striped disc on a pole, facing the player with a slight turn towards the cannon
export function makeTarget() {
  const g = group(), disc = group(), pole = mesh(new T.CylinderGeometry(0.17, 0.2, 6.6, 14), mat(0x9c6236, { roughness: 0.85 }), 0, 1.3, 0);
  [[1.45, '#e63946', 0.34], [1.18, '#fff', 0.4], [0.88, '#e63946', 0.46], [0.58, '#fff', 0.52], [0.3, '#e63946', 0.6]].forEach(([r, c, d]) => {
    const pts = [new T.Vector2(0, -d / 2), new T.Vector2(r - 0.05, -d / 2), new T.Vector2(r, -d / 2 + 0.05), new T.Vector2(r, d / 2 - 0.05), new T.Vector2(r - 0.05, d / 2), new T.Vector2(0, d / 2)];
    const l = new T.LatheGeometry(pts, 48); l.rotateX(Math.PI / 2); disc.add(mesh(l, mat(c, { roughness: 0.4, emissive: c, emissiveIntensity: 0 })));
  });
  const cap = mesh(ball, mat(0xffffff, { roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0 }), 0, 1.42, 0); cap.scale.set(0.75, 0.16, 0.26); disc.add(cap);   // a bit of snow on top
  disc.position.set(0, 4.58, 0.25); disc.rotation.y = -0.38; g.add(pole, disc);
  g.userData = { pole, disc };
  return g;
}
// Distance markers: a short post every step, a lamp-topped flagpole every 50 m
export function makePost() { const g = group(mesh(new T.CylinderGeometry(0.09, 0.11, 0.85, 10), mat(0x9c6236, { roughness: 0.9 }), 0, 0.35, 0)), s = mesh(ball, mat(0xffffff), 0, 0.79, 0); s.scale.set(0.15, 0.09, 0.15); g.add(s); return g; }
export function makeFlag(color, h = 1.7) {
  const g = group(mesh(new T.CylinderGeometry(0.06, 0.08, h, 10), mat(0xf1f3f5, { roughness: 0.4 }), 0, h / 2 - 0.1, 0));
  const cloth = mesh(new T.PlaneGeometry(1.15, 0.62, 12, 1), mat(color, { roughness: 0.6, side: T.DoubleSide }), 0, h - 0.5, 0);
  cloth.geometry.translate(0.6, 0, 0); g.add(cloth);
  const lamp = mat(0xffd166, { roughness: 0.25, emissive: 0xffc94d, emissiveIntensity: 0.1 }), b = mesh(ball, lamp, 0, h - 0.05, 0); b.scale.setScalar(0.15); g.add(b);
  const rest = cloth.geometry.attributes.position.array.slice();
  g.userData = { lamp, wave(t, w) {   // flutters the way the wind blows
    const p = cloth.geometry.attributes.position, dir = w < 0 ? -1 : 1;
    for (let i = 0; i < p.count; i++) { const x = rest[i * 3]; p.setXYZ(i, x * dir, rest[i * 3 + 1] * (1 - x * 0.35) - x * 0.12, Math.sin(x * 5 - t * 7) * 0.13 * x); }
    p.needsUpdate = true; cloth.geometry.computeVertexNormals();
  } };
  return g;
}
