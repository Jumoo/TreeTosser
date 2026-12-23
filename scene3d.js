// Tree Tosser - Copyright (c) 2026 Jumoo. Licensed under the GNU AGPL v3: see LICENSE.
// The 3D view. The game itself stays flat: all the physics happens on the plane z = 0, and this only draws it.
//
// The camera always faces straight at that plane and gets its raised viewpoint from an off-centre lens
// (see aimCamera). So z = 0 is never distorted: a metre there covers `scale` pixels wherever it is on screen,
// and the 2D canvas on top (HUD, labels, touch) lines up with the 3D world exactly.
import * as T from './vendor/three/three.min.js';
import * as M from './models3d.js';

const LANE_BACK = 3.4, LANE_FRONT = 2.4;   // the strip of snow the game is played on
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = i => { const s = Math.sin(i * 127.1) * 43758.5453; return s - Math.floor(s); };

const DAY = { top: 0x2f93dd, low: 0xcdeafc, sun: 0xffe6bd, sunI: 2.7, hemiSky: 0xa9cfff, hemiGround: 0x8fb2ea, hemiI: 1.0, snow: 0xf4f8ff, env: 0.38 };
const DARK = { top: 0x0a1433, low: 0x3c5f9a, sun: 0xa9c4ff, sunI: 0.95, hemiSky: 0x4c70b8, hemiGround: 0x223a68, hemiI: 0.9, snow: 0xdfeaff, env: 0.22 };

// Ground height. Must match HEIGHT_GLSL below: this one places the scenery, that one draws the snow.
function backHeight(x, d) {
  const near = 1.3 * Math.sin(x * 0.06 + d * 0.045) + 1.1 * Math.sin(x * 0.027 - d * 0.08 + 2) + 0.6;
  const far = smooth(45, 230, d), r1 = Math.sin(x * 0.021 + d * 0.004), r2 = Math.sin(x * 0.047 + d * 0.019 + 1.3), r3 = Math.sin(d * 0.045 + x * 0.006);
  return near + far * (17 + 13 * r1 + 7 * r2 + 9 * r3);
}
const HEIGHT_GLSL = /* glsl */`
  uniform vec3 uTerr; uniform float uHill;
  float laneH(float x) {
    if (x < 12.0) return 0.0;
    float t = min(1.0, (x - 12.0) / 30.0), env = t * t * (3.0 - 2.0 * t) * (1.0 + x / 250.0) * uHill;
    return env * (2.2 * (1.0 + sin(x * 0.045 - 1.2 + uTerr.x)) + 1.2 * sin(x * 0.11 + 0.5 + uTerr.y) + 3.0 * (1.0 + sin(x * 0.023 + 2.0 + uTerr.z)) - 1.5);
  }
  float backH(float x, float d) {
    float near = 1.3 * sin(x * 0.06 + d * 0.045) + 1.1 * sin(x * 0.027 - d * 0.08 + 2.0) + 0.6;
    float far = smoothstep(45.0, 230.0, d), r1 = sin(x * 0.021 + d * 0.004), r2 = sin(x * 0.047 + d * 0.019 + 1.3), r3 = sin(d * 0.045 + x * 0.006);
    return near + far * (17.0 + 13.0 * r1 + 7.0 * r2 + 9.0 * r3);
  }
  float snowH(float x, float z) {
    float d = -z, s = smoothstep(${LANE_BACK.toFixed(1)}, 24.0, d), l = laneH(x);
    return mix(l, l * 0.6 + backH(x, d), s) + 0.35 * smoothstep(${LANE_BACK.toFixed(1)}, 4.6, d) * (1.0 - s);   // a little bank behind the lane
  }`;

export function create({ canvas, groundH, groundSlope, low }) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = T.NeutralToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  scene.fog = new T.Fog(0xffffff, 60, 700);
  const add = o => { scene.add(o); return o; };

  // soft studio reflections for the shiny things
  {
    const s = new T.Scene(), pm = new T.PMREMGenerator(renderer);
    const panel = (c, i, x, y, z, w, h) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    s.add(new T.Mesh(new T.SphereGeometry(20, 16, 12), new T.MeshBasicMaterial({ color: 0x9cc4ea, side: T.BackSide })));
    panel(0xffffff, 9, 5, 9, 7, 7, 5); panel(0xfff0d0, 4, -9, 4, 5, 3, 7); panel(0xffffff, 1.5, 0, -10, 0, 20, 20);
    scene.environment = pm.fromScene(s, 0.03).texture; pm.dispose();
  }

  const hemi = add(new T.HemisphereLight(0xffffff, 0xffffff, 1)), sun = add(new T.DirectionalLight(0xffffff, 2)); add(sun.target);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(low ? 1024 : 2048); sun.shadow.normalBias = 0.05; sun.shadow.bias = -0.0004; sun.shadow.radius = 3;
  const treeLight = add(new T.PointLight(0xffc36b, 0, 14, 1.6));

  // ---- sky: a gradient behind everything, then a sun and moon pinned to the spot you can click
  const sky = add(new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    depthTest: false, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new T.Vector3() }, uLow: { value: new T.Vector3() }, uHorizon: { value: 0.5 }, uNight: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 } },
    vertexShader: 'varying vec2 vP; void main() { vP = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: /* glsl */`varying vec2 vP; uniform vec3 uTop, uLow; uniform float uHorizon, uNight, uTime, uAspect;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        float k = clamp((vP.y - uHorizon) / (1.0 - uHorizon), 0.0, 1.0);
        vec3 c = mix(uLow, uTop, pow(k, 0.75));
        vec2 g = vP * vec2(uAspect, 1.0) * 9.0, id = floor(g), f = fract(g) - 0.5 - 0.6 * (vec2(h(id), h(id + 7.0)) - 0.5);
        float on = step(0.72, h(id + 3.0)), tw = 0.75 + 0.25 * sin(uTime * 1.2 + h(id) * 40.0), r = length(f);
        float star = smoothstep(0.05, 0.0, r) + 0.5 * smoothstep(0.16, 0.0, abs(f.x) + abs(f.y) * 9.0) + 0.5 * smoothstep(0.16, 0.0, abs(f.y) + abs(f.x) * 9.0);
        gl_FragColor = vec4(c + vec3(1.0, 0.95, 0.8) * star * on * tw * uNight * smoothstep(0.05, 0.4, k), 1.0);
      }`,
  })));
  sky.frustumCulled = false; sky.renderOrder = -10;
  const glowTex = M.canvasTexture(128, 128, (c, w) => { const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, w); });
  const glow = (color, opacity = 1) => new T.Sprite(new T.SpriteMaterial({ map: glowTex, color, opacity, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false, toneMapped: false }));
  const plain = (color, o) => new T.MeshBasicMaterial({ color, fog: false, toneMapped: false, ...o });
  const sunBall = add(new T.Mesh(new T.SphereGeometry(1, 32, 20), M.mat(0xffd84d, { emissive: 0xffc21a, emissiveIntensity: 0.75, fog: false, roughness: 0.6 }))), sunGlow = add(glow(0xffe08a, 0.5));
  const moon = add(new T.Group()), moonMat = M.mat(0xf4efd9, { emissive: 0xc9c3a4, emissiveIntensity: 0.55, fog: false, roughness: 1 });
  moon.add(new T.Mesh(new T.SphereGeometry(1, 32, 20), moonMat));
  for (const [x, y, r] of [[-0.35, 0.25, 0.22], [0.3, -0.2, 0.17], [0.12, 0.5, 0.12], [-0.2, -0.42, 0.15], [0.55, 0.28, 0.1]]) {
    const c = new T.Mesh(new T.SphereGeometry(r, 16, 10), plain(0xcfc9ae)); c.position.set(x, y, Math.sqrt(1 - x * x - y * y)); c.scale.z = 0.2; c.lookAt(c.position.clone().multiplyScalar(2)); moon.add(c);
  }

  // ---- snow: one grid that always fills the view, shaped in the vertex shader
  const rowsZ = [LANE_FRONT];
  for (let z = LANE_FRONT - 0.5; z > -LANE_BACK; z -= 0.8) rowsZ.push(z);
  for (let d = LANE_BACK, s = 0.5; d < 2600; d += s, s *= d < 60 ? 1.13 : d < 330 ? 1.035 : 1.3) rowsZ.push(-d);
  const COLS = low ? 200 : 320, U = {
    uTerr: { value: new T.Vector3() }, uHill: { value: 1 }, uEye: { value: new T.Vector3() }, uHalf: { value: 1 }, uDeep: { value: 30 },
    uPx: { value: 1 }, uStep: { value: 10 }, uTarget: { value: new T.Vector3() }, uIce: { value: new T.Vector2() }, uBlob: { value: new T.Vector3() }, uNight: { value: 0 }, uTime: { value: 0 },
  };
  function snowGrid(rows) {   // rows: [z, drop, side]: drop = metres below the surface, side = 1 on the cliff face
    const pos = [], side = [], idx = [];
    rows.forEach(([z, drop, s], j) => { for (let i = 0; i <= COLS; i++) { pos.push(i / COLS * 2 - 1, drop, z); side.push(s); if (j && i < COLS) { const a = (j - 1) * (COLS + 1) + i, b = a + COLS + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); } } });
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(pos.length).fill(0), 3));
    g.setAttribute('aSide', new T.BufferAttribute(new Float32Array(side), 1)); g.setIndex(idx); return g;
  }
  const lip = 0.45, lipRows = Array.from({ length: 6 }, (_, i) => { const a = i / 5 * Math.PI / 2; return [LANE_FRONT + Math.sin(a) * lip, (1 - Math.cos(a)) * lip, i / 5]; });
  const snowMat = M.mat(0xffffff, { roughness: 0.85 });
  snowMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute float aSide; uniform vec3 uEye; uniform float uHalf, uDeep; varying vec3 vW; varying float vDrop, vSide; ${HEIGHT_GLSL}`)
      .replace('#include <beginnormal_vertex>', `
        float wz = position.z, wx = uEye.x + position.x * uHalf * (uEye.z - wz) / uEye.z;
        float hh = snowH(wx, wz), e = 0.15 + 0.004 * -min(wz, 0.0);
        vec3 nTop = normalize(vec3(-(snowH(wx + e, wz) - snowH(wx - e, wz)) / (2.0 * e), 1.0, wz > -${LANE_BACK.toFixed(1)} ? 0.0 : -(snowH(wx, wz + e) - snowH(wx, wz - e)) / (2.0 * e)));
        float ang = aSide * 1.5707963;
        vec3 objectNormal = normalize(nTop * cos(ang) + vec3(0.0, 0.0, 1.0) * sin(ang));`)
      .replace('#include <begin_vertex>', `
        vDrop = aSide > 1.5 ? uDeep : position.y; vSide = min(aSide, 1.0);
        vec3 transformed = vec3(wx, hh - vDrop, wz); vW = transformed;`);
    sh.vertexShader = sh.vertexShader.replace('float ang = aSide', 'float ang = min(aSide, 1.0)');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; varying float vDrop, vSide; uniform vec3 uTarget, uBlob; uniform vec2 uIce; uniform float uPx, uStep, uNight, uTime;
      float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      // The cliff face pattern at one size (k). Its height is measured in uPx, so it stays readable when zoomed out.
      float dripAt(float x, float k) { return 0.62 + 0.22 * sin(x * 1.9 / k) + 0.13 * sin(x * 4.3 / k + 1.0) + 0.3 * n2(vec2(x * 0.9 / k, 2.0)); }
      float wiggleAt(vec2 p, float k) { return 0.25 * sin(p.x * 0.5 / k) + 0.3 * n2(p * 0.5 / k); }
      vec3 stonesAt(vec3 earth, vec2 p, float k, float grow) {   // grow: 0 = none, 1 = full size
        vec2 c = p / k * vec2(0.8, 1.1), id = floor(c); vec2 q = fract(c) - 0.5 - 0.4 * (vec2(h2(id), h2(id + 5.0)) - 0.5);
        float stone = step(0.6, h2(id + 9.0)) * step(0.01, grow) * smoothstep(0.26, 0.22, (length(q * vec2(0.8, 1.2)) + 0.08 * h2(id)) / max(grow, 0.01));
        return mix(earth, mix(vec3(0.5, 0.36, 0.26), vec3(0.36, 0.24, 0.17), smoothstep(-0.12, 0.2, q.y)), stone);
      }`)
      .replace('#include <color_fragment>', `
        float k = max(1.0, uPx), lane = smoothstep(-${LANE_BACK.toFixed(1)} - 0.1, -${LANE_BACK.toFixed(1)} + 0.1, vW.z);
        // cliff face: a thick, dripping cap of snow over banded earth with stones in it
        // Its width only comes in fixed sizes (1, 2, 4...) that fade into each other. Dividing x by the zoom itself
        // would send the pattern racing sideways whenever the zoom changes, faster the further you are from x = 0.
        float size = log2(k), kA = exp2(floor(size)), kB = kA * 2.0, toB = smoothstep(0.2, 0.8, fract(size));
        float drip = mix(dripAt(vW.x, kA), dripAt(vW.x, kB), toB) * k;
        float under = smoothstep(drip - 0.02 * k, drip + 0.02 * k, vDrop) * step(0.99, vSide);
        float band = vDrop / k + mix(wiggleAt(vW.xy, kA), wiggleAt(vW.xy, kB), toB);
        vec3 earth = mix(vec3(0.33, 0.19, 0.115), vec3(0.24, 0.13, 0.085), smoothstep(0.45, 0.55, fract(band * 0.55)));
        earth = stonesAt(stonesAt(earth, vec2(vW.x, vDrop), kA, 1.0 - toB), vec2(vW.x, vDrop), kB, toB);
        earth *= mix(0.45, 1.0, smoothstep(0.0, 0.5 * k, vDrop - drip)) * mix(1.0, 0.55, smoothstep(1.0, 7.0, vDrop / k));
        // the lane: a groove at each distance marker and, in target mode, the scoring zone
        float m = abs(fract(vW.x / uStep + 0.5) - 0.5) * uStep;
        float painted = max(lane, 0.0) * step(4.0, vW.x);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.8, 0.98), painted * (1.0 - smoothstep(0.05 * k, 0.09 * k, m)));
        // a frozen stretch: blue, with pale scratches
        float ice = lane * smoothstep(uIce.x - 0.6, uIce.x + 0.6, vW.x + n2(vW.zz * 1.7) - 0.5) * (1.0 - smoothstep(uIce.y - 0.6, uIce.y + 0.6, vW.x + n2(vW.zz * 1.3 + 7.0) - 0.5)) * step(0.1, uIce.y);
        float scratch = smoothstep(0.93, 0.98, sin(vW.x * 0.9 + vW.z * 2.3 + 2.0 * n2(vW.xz * 0.5)));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.2, 0.55, 0.85), vec3(0.75, 0.92, 1.0), 0.6 * n2(vW.xz * vec2(0.5, 1.5)) * 0.6 + 0.4 * scratch), ice * 0.85);
        if (uTarget.z > 0.5) {
          float off = abs(vW.x - uTarget.x) / uTarget.y, aa = 0.05 * k / uTarget.y, edge = smoothstep(0.0, 0.25, drip * 0.55 - vDrop);
          vec3 zone = diffuseColor.rgb;
          zone = mix(zone, vec3(1.0, 0.83, 0.42), (1.0 - smoothstep(1.0 - aa, 1.0 + aa, off)) * 0.75);
          zone = mix(zone, vec3(1.0, 0.62, 0.1), 1.0 - smoothstep(0.5 - aa, 0.5 + aa, off));
          zone = mix(zone, vec3(0.86, 0.05, 0.07), 1.0 - smoothstep(0.12 - aa, 0.12 + aa, off));
          diffuseColor.rgb = mix(diffuseColor.rgb, zone, lane * smoothstep(-${(LANE_BACK - 0.5).toFixed(1)}, -${(LANE_BACK - 0.7).toFixed(1)}, vW.z) * edge);
        }
        // shadow straight below whatever is flying, so you can judge where it is
        vec2 b = vec2(vW.x - uBlob.x, vW.z * 1.3) / uBlob.y;
        diffuseColor.rgb *= 1.0 - uBlob.z * lane * (1.0 - smoothstep(0.55, 1.0, length(b)));
        diffuseColor.rgb = mix(diffuseColor.rgb, earth, under);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n        roughnessFactor = mix(roughnessFactor, 0.12, ice);')
      .replace('#include <emissivemap_fragment>', `
        { vec2 g = vW.xz * 5.0, gi = floor(g); float s = h2(gi); s = step(0.985, s) * smoothstep(0.35, 0.0, length(fract(g) - 0.5)) * (0.5 + 0.5 * sin(uTime * 2.0 + s * 9000.0));
          totalEmissiveRadiance += vec3(0.7, 0.85, 1.0) * s * (1.0 - under) * uNight * smoothstep(40.0, 5.0, -vW.z) / k; }`);
  };
  const top = add(new T.Mesh(snowGrid(rowsZ.map(z => [z, 0, 0]).reverse()), snowMat));
  const face = add(new T.Mesh(snowGrid([...lipRows, [LANE_FRONT + lip, lip + 1.2, 1], [LANE_FRONT + lip, 0, 2]]), snowMat));
  for (const m of [top, face]) { m.frustumCulled = false; m.receiveShadow = true; }

  // ---- scenery, repeated for ever by hashing its grid cell
  const vc = (o = {}) => M.mat(0xffffff, { vertexColors: true, roughness: 0.75, ...o });
  const dummy = new T.Object3D(), ZERO = new T.Matrix4().makeScale(0, 0, 0);
  function crowd(geo, max, shadow = true, material = vc()) {
    const m = add(new T.InstancedMesh(geo, material, max)); m.castShadow = shadow; m.receiveShadow = shadow; m.frustumCulled = false; m.count = 0; return m;
  }
  const put = (m, x, y, z, s, ry = 0, sy = s, rz = 0) => {
    if (m.count >= m.instanceMatrix.count) return;
    dummy.position.set(x, y, z); dummy.scale.set(s, sy, s); dummy.rotation.set(0, ry, rz); dummy.updateMatrix(); m.setMatrixAt(m.count++, dummy.matrix);
  };
  const pines = crowd(M.pineGeo(1), 420), farPines = crowd(M.pineGeo(0), low ? 700 : 1500, false);
  const props = [crowd(M.snowmanGeo(), 40), crowd(M.giftGeo(0xe63946, 0xffd166), 60), crowd(M.giftGeo(0x3a86ff, 0xffffff), 60), crowd(M.giftGeo(0x2fa857, 0xe63946), 60), crowd(M.candyGeo(), 90)];
  const clouds = [0, 1, 2].map(i => { const c = crowd(M.cloudGeo(i), 24, false, vc({ roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.12, fog: false })); return c; });
  const cabins = Array.from({ length: 4 }, () => add(M.makeCabin()));
  const landH = (x, d) => { const s = smooth(LANE_BACK, 24, d), l = groundH(x); return mix(l, l * 0.6 + backHeight(x, d), s) + 0.35 * smooth(LANE_BACK, 4.6, d) * (1 - s); };
  const PINE_ROWS = [[7.5, 5.5, 0.4], [12, 5, 0.55], [18, 5, 0.6], [26, 6, 0.65], [36, 7, 0.7], [50, 8, 0.75]], FAR_ROWS = Array.from({ length: 11 }, (_, i) => [66 + i * 16, 9 + i * 0.6, 0.5]);
  const CABIN_GAP = 96;
  let sceneryKey = '';
  function placeScenery(v, eye, half) {
    const span = d => half * (eye.z + d) / eye.z * 1.05 + 6;
    const key = [Math.round(eye.x / 4), Math.round(half / 4), Math.round(eye.z / 6), v.terr.join(), v.hill].join('|');
    if (key === sceneryKey) return; sceneryKey = key;
    for (const m of [pines, farPines, ...props]) m.count = 0;
    const cabinAt = i => ({ x: i * CABIN_GAP - 5 + (i ? hash(i + 90) * 30 : 0), d: i ? 13 + hash(i + 91) * 5 : 11 });
    const nearCabin = (x, d) => { const c = cabinAt(Math.round((x + 5) / CABIN_GAP)), c2 = cabinAt(Math.round((x - 25) / CABIN_GAP)); return [c, c2].some(c => Math.abs(x - c.x) < 5.5 && d < c.d + 5 && d > c.d - 9); };
    for (const [rows, m, far] of [[PINE_ROWS, pines], [FAR_ROWS, farPines, true]]) for (const [d0, gap, fill] of rows) {
      const w = span(d0);
      for (let i = Math.floor((eye.x - w) / gap); i <= (eye.x + w) / gap; i++) {
        const s = i * 7.3 + d0 * 31.7;
        // woods come and go along the way
        if (hash(s) > fill * (0.75 + 0.5 * Math.sin(i * gap * 0.03 + d0 * 0.2))) continue;
        const x = (i + hash(s + 1)) * gap, d = d0 + (hash(s + 2) - 0.5) * (far ? 14 : 4);
        if (nearCabin(x, d) || (d0 < 10 && x < 9 && x > -9)) continue;
        put(m, x, landH(x, d) - 0.15, -d, (far ? 6.5 : 4 + Math.min(2, d0 / 18)) * (0.7 + hash(s + 3) * 0.65), hash(s + 4) * 6.3);
      }
    }
    // bits and pieces along the back of the lane
    const w = span(6);
    for (let i = Math.floor((eye.x - w) / 7); i <= (eye.x + w) / 7; i++) {
      const s = i * 3.17 + 400, r = hash(s), x = (i + 0.2 + hash(s + 1) * 0.6) * 7, d = 4.7 + hash(s + 2) * 1.4;
      if (x > -6 && x < 6) continue;
      if (r < 0.14) put(props[0], x, landH(x, d) - 0.1, -d, 1 + hash(s + 3) * 0.3, (hash(s + 4) - 0.5) * 0.9);
      else if (r < 0.34) for (let j = 0; j < 3; j++) { const k = hash(s + j * 9), gx = x + j * 1.15 - 1; put(props[1 + ((i + j) % 3 + 3) % 3], gx, landH(gx, d + (j % 2) * 0.7) - 0.08, -d - (j % 2) * 0.7, 0.75 + k * 0.45, k * 2 - 1); }
      else if (r < 0.52) { put(props[4], x, landH(x, d) - 0.3, -d, 1.15, 0.2, 1.15, -0.06); put(props[4], x - 0.35, landH(x, d) - 0.3, -d, 1.15, Math.PI + 0.2, 1.0, 0.06); }
    }
    for (const m of [pines, farPines, ...props]) m.instanceMatrix.needsUpdate = true;
    const c0 = Math.floor((eye.x - span(12)) / CABIN_GAP);
    cabins.forEach((c, j) => { const p = cabinAt(c0 + j + (c0 + j < 0 ? 0 : 0)); c.visible = c0 + j >= 0; c.position.set(p.x, landH(p.x, p.d) - 0.25, -p.d); c.rotation.y = j % 2 ? -0.3 : 0.28; });
  }
  function placeClouds(eye, half, t) {
    const gap = 46;
    clouds.forEach((m, k) => {
      m.count = 0; const d = 90 + k * 75, w = half * (eye.z + d) / eye.z + 20, drift = t * (1.1 - k * 0.25);
      for (let i = Math.floor((eye.x - w - drift) / gap); i <= (eye.x + w - drift) / gap; i++) {
        const s = i * 5.1 + k * 77; if (hash(s) < 0.35) continue;
        const sc = (2 + hash(s + 1) * 2) * (1 + k * 0.45);
        put(m, (i + hash(s + 2)) * gap + drift, 52 + k * 26 + hash(s + 3) * 24, -d, sc, 0, sc * 0.8);
      }
      m.instanceMatrix.needsUpdate = true;
    });
  }

  // ---- the game pieces
  const cannon = add(M.makeCannon()), things = M.makeThings(), holder = add(new T.Group()), spin = new T.Group();
  holder.add(spin); for (const k in things) spin.add(things[k]);
  const halo = add(glow(0xffe2a8, 0)), target = add(M.makeTarget()), targetGlow = add(glow(0xffd58a, 0)), bestFlag = add(M.makeFlag(0xffc928, 2.6));
  const beamTex = M.canvasTexture(256, 128, (c, w, h) => {   // soft cone of light, fading out along its length
    const d = c.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = x / w, r = Math.abs(y / h - 0.5) * 2 / (0.12 + u * 0.88); d.data.set([255, 255, 255, 255 * (1 - u) ** 1.4 * Math.max(0, 1 - r * r) ** 1.5], (y * w + x) * 4); }
    c.putImageData(d, 0, 0);
  });
  const beam = add(new T.Mesh(new T.PlaneGeometry(9, 3.4), plain(0xffdf8f, { map: beamTex, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending })));
  beam.position.set(6.2, 1.05, 0.5); beam.rotation.z = 0.02;
  const heap = add(M.mesh(new T.SphereGeometry(1, 28, 14), M.mat(0xffffff, { roughness: 0.85 })));
  const posts = Array.from({ length: 34 }, () => add(M.makePost())), flags = Array.from({ length: 10 }, () => add(M.makeFlag(0xe63946))), flagGlow = flags.map(() => add(glow(0xffcf66, 0)));
  // level obstacles: built when a level starts, thrown away when it ends
  let obsKey = null; const obsG = add(new T.Group());
  function placeObstacles(list, t) {
    if (list !== obsKey) {
      obsKey = list; obsG.traverse(m => { if (m.isMesh) { if (m.geometry.type !== 'SphereGeometry') m.geometry.dispose(); m.material.dispose(); } }); obsG.clear();
      for (const o of list) obsG.add(M.makeObstacle(o));
    }
    U.uIce.value.set(0, 0);
    list.forEach((o, i) => {
      const g = obsG.children[i], u = g.userData, wob = o.hitT < 1.2 ? Math.sin(o.hitT * 26) * 0.09 * (1 - o.hitT / 1.2) : 0;
      if (o.k === 'ice') { U.uIce.value.set(o.x, o.x2); return; }
      g.position.set(o.x, o.gy + (o.y || 0), 0); g.rotation.z = wob;
      if (u.lights) u.lights.forEach((m, j) => { m.emissiveIntensity = 0.25 + night * (0.9 + 0.7 * Math.sin(t * 3 + j * 1.7)); });
      if (u.ring) { u.ring.material.emissive.set(o.done ? 0x33dd77 : 0xffffff); u.ring.material.emissiveIntensity = o.done ? 0.55 : 0.05 + night * 0.1; g.scale.setScalar(o.hitT < 0.6 ? 1 + 0.2 * Math.sin(o.hitT / 0.6 * Math.PI) : 1); }
      if (u.sled) { g.scale.setScalar(1.7); u.sled.rotation.y = mix(u.sled.rotation.y, (o.dir || 1) > 0 ? -0.25 : Math.PI + 0.25, 0.12); u.sled.rotation.z = Math.sin(t * 2.3) * 0.05; u.legs.forEach((l, j) => { l.rotation.z = Math.sin(t * 9 + j * 1.6) * 0.6; }); }
    });
  }
  const dots = (max, o) => { const m = add(new T.InstancedMesh(new T.SphereGeometry(1, 10, 8), M.mat(0xffffff, o), max)); m.frustumCulled = false; m.count = 0; m.setColorAt(0, new T.Color()); m.instanceMatrix.setUsage(T.DynamicDrawUsage); return m; };
  const puffs = dots(400, { roughness: 0.9 }), trailDots = dots(700, { roughness: 0.4 }), guide = dots(8, { roughness: 0.4, emissive: 0xffb020 });
  puffs.castShadow = true;
  const col = new T.Color();
  const dot = (m, x, y, z, r, c) => { if (m.count >= m.instanceMatrix.count) return; dummy.position.set(x, y, z); dummy.scale.setScalar(r); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); m.setColorAt(m.count, col.set(c)); m.setMatrixAt(m.count++, dummy.matrix); };
  const flush = m => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; };

  // ---- falling snow: a box of flakes that wraps round the view, so they pass behind and in front of things
  const FLAKES = 1200, fl = new T.BufferGeometry(), fp = new Float32Array(FLAKES * 3), fs = new Float32Array(FLAKES);
  for (let i = 0; i < FLAKES; i++) { fp.set([Math.random(), Math.random(), Math.random()], i * 3); fs[i] = Math.random(); }
  fl.setAttribute('position', new T.BufferAttribute(fp, 3)); fl.setAttribute('aSeed', new T.BufferAttribute(fs, 1));
  const flakeU = { uBox: { value: new T.Vector3() }, uCorner: { value: new T.Vector3() }, uDrift: { value: new T.Vector2() }, uTime: U.uTime, uSize: { value: 1 }, uEyeZ: { value: 1 }, uShade: { value: 1 } };
  const flakes = add(new T.Points(fl, new T.ShaderMaterial({
    uniforms: flakeU, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`attribute float aSeed; uniform vec3 uBox, uCorner; uniform vec2 uDrift; uniform float uTime, uSize, uEyeZ; varying float vA;
      void main() {
        vec3 p = position * uBox;
        p.x += uDrift.x * (0.7 + aSeed * 0.6) + sin(uTime * (0.6 + aSeed) + aSeed * 40.0) * 0.5; p.y -= uDrift.y * (0.7 + aSeed * 0.6);
        p = uCorner + mod(p - uCorner, uBox);
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uSize * (0.6 + aSeed * 0.7) * uEyeZ / -mv.z, 1.5, uSize * 2.6); vA = 0.6 + 0.35 * aSeed;
      }`,
    fragmentShader: 'varying float vA; uniform float uShade; void main() { float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(uShade), vA * smoothstep(0.5, 0.32, r)); }',
  })));
  flakes.frustumCulled = false; flakes.renderOrder = 5;

  // ---- per-frame state that only matters to the look
  let night = -1, eyeY = null, sway = 0, time = 0, squash = 0, squashV = 0, lastState = '', yaw = 0, flat = 0, muzzleKick = 0, camVX = 0, lastCam = null, ratio = 0, seen = 0, spent = 0, before = null, tuned = false;
  const eye = new T.Vector3(), tmp = new T.Vector3(), mixC = (a, b) => new T.Color(a).lerp(new T.Color(b), night);
  const srgb = c => { const o = {}; c.getRGB(o, T.SRGBColorSpace); return [o.r, o.g, o.b]; };
  function setNight(to, dt) {
    const n = night < 0 ? to : clamp(night + Math.sign(to - night) * dt * 1.8, 0, 1); if (n === night) return; night = n;
    sky.material.uniforms.uTop.value.fromArray(srgb(mixC(DAY.top, DARK.top))); sky.material.uniforms.uLow.value.fromArray(srgb(mixC(DAY.low, DARK.low)));
    scene.fog.color.copy(mixC(DAY.low, DARK.low)); U.uNight.value = sky.material.uniforms.uNight.value = n;
    sun.color.copy(mixC(DAY.sun, DARK.sun)); sun.intensity = mix(DAY.sunI, DARK.sunI, n);
    hemi.color.copy(mixC(DAY.hemiSky, DARK.hemiSky)); hemi.groundColor.copy(mixC(DAY.hemiGround, DARK.hemiGround)); hemi.intensity = mix(DAY.hemiI, DARK.hemiI, n);
    scene.environmentIntensity = mix(DAY.env, DARK.env, n); snowMat.color.copy(mixC(DAY.snow, DARK.snow)); heap.material.color.copy(snowMat.color);
    for (const c of clouds) c.material.color.copy(mixC(0xffffff, 0x5b78b5)), c.material.emissiveIntensity = mix(0.25, 0.04, n);
    for (const c of cabins) c.userData.glass.emissiveIntensity = mix(0.25, 2.2, n);
    for (const d of target.userData.disc.children) d.material.emissiveIntensity = mix(0.22, 0.4, n);
    guide.material.emissiveIntensity = 0.35 + n * 0.6;
    cannon.userData.lamp.emissiveIntensity = mix(0.2, 2.5, n); beam.material.opacity = n * 0.55; beam.visible = n > 0;
    flakeU.uShade.value = mix(1, 0.88, n);
  }
  function aimCamera(v, dt) {
    const { W, H, scale } = v, vh = H / scale, left = v.camX - W * 0.35 / scale, right = left + W / scale, topY = v.groundY / scale, bottom = topY - vh;
    let sum = 0; for (let i = 0; i < 9; i++) sum += groundH(mix(left, right, i / 8)) / 9;
    const want = Math.min(Math.max(sum, groundH(v.camX) * 0.8) + vh * 0.36, topY - vh * 0.12);
    eyeY = eyeY === null ? want : mix(eyeY, want, Math.min(1, dt * 2.5));
    if (lastCam !== null && dt > 0) camVX = mix(camVX, clamp((v.camX - lastCam) / dt, -80, 80), Math.min(1, dt * 3)); lastCam = v.camX;
    sway = v.state === 'menu' ? Math.sin(time * 0.35) * 2.5 : mix(sway, clamp(camVX * 0.05, -4, 4), Math.min(1, dt * 2));   // the view leans gently: only the depth moves, never z = 0
    eye.set((left + right) / 2 + sway * vh / 32, eyeY, vh * 1.3);
    camera.position.copy(eye); camera.updateMatrixWorld();
    const n = Math.max(0.5, eye.z * 0.12), k = n / eye.z;
    camera.near = n; camera.far = eye.z + 2700;
    camera.projectionMatrix.makePerspective((left - eye.x) * k, (right - eye.x) * k, (topY - eye.y) * k, (bottom - eye.y) * k, n, camera.far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    return { left, right, topY, bottom, vh, half: Math.max(right - eye.x, eye.x - left) * 1.03 };
  }
  // world point -> CSS pixels, for the 2D labels
  function project(x, y, z = 0) { tmp.set(x, y, z).project(camera); return { x: (tmp.x + 1) / 2 * size.W, y: (1 - tmp.y) / 2 * size.H }; }
  const size = { W: 0, H: 0, r: 0 };
  // where something at depth z has to be to appear above (x, y) of the play plane
  const pin = (o, sx, sy, dist, v) => { const wx = v.camX + (sx - v.W * 0.35) / v.scale, wy = (v.groundY - sy) / v.scale, k = dist / eye.z; o.position.set(eye.x + (wx - eye.x) * k, eye.y + (wy - eye.y) * k, eye.z - dist); return k / v.scale; };

  function render(v, dt) {
    time += dt;
    // drop the resolution a notch if this device can't keep up
    if (!ratio) ratio = Math.min(v.DPR, low ? 1.5 : 2);
    if (!tuned && dt > 0 && dt < 0.05) {
      spent += dt;
      if (++seen >= 90) {
        const avg = spent / seen; seen = spent = 0;
        if (before && avg > before.avg * 0.9) { ratio = before.ratio; tuned = true; }   // no faster: the frame rate is capped, not the drawing, so put it back
        else if (avg > 0.022 && ratio > 0.75) { before = { avg, ratio }; ratio = Math.max(0.75, ratio * 0.75); }
        else before = null;
      }
    }
    if (size.W !== v.W || size.H !== v.H || size.r !== ratio) { Object.assign(size, { W: v.W, H: v.H, r: ratio }); renderer.setPixelRatio(ratio); renderer.setSize(v.W, v.H); }
    setNight(v.night ? 1 : 0, dt);
    const view = aimCamera(v, dt), { half, vh } = view, px = Math.max(1, 18 / v.scale), big = 24 / v.scale;   // big: keeps signs readable when zoomed out
    const { tree, state, P } = v, flash = v.flashT < 1.2 ? 1 + 2 * (1 - v.flashT / 1.2) * (0.5 + 0.5 * Math.sin(v.flashT * 30)) : 1;

    // sky
    const su = sky.material.uniforms; su.uTime.value = U.uTime.value = time; su.uAspect.value = v.W / v.H; su.uHorizon.value = clamp((eye.y - view.bottom) / vh, 0, 0.9) + 0.02;
    scene.fog.near = eye.z - 12; scene.fog.far = eye.z + 250 + vh * 2.2;   // haze starts just behind the lane, so the game pieces stand out
    let k = pin(sunBall, v.W * 0.8, v.H * (0.18 + night * 1.2), eye.z + 1500, v); sunBall.scale.set(44 * k, 44 * k, 4 * k); sunGlow.position.copy(sunBall.position); sunGlow.position.z -= 60; sunGlow.scale.setScalar(300 * k); sunBall.visible = sunGlow.visible = night < 1;
    k = pin(moon, v.W * 0.8, v.H * (0.18 + (1 - night) * 1.2), eye.z + 1500, v); moon.scale.set(44 * k, 44 * k, 8 * k); moon.visible = night > 0;
    placeClouds(eye, half, time);

    // ground
    U.uTerr.value.fromArray(v.terr); U.uHill.value = v.hill; U.uEye.value.copy(eye); U.uHalf.value = half; U.uDeep.value = vh + 25; U.uPx.value = px; U.uStep.value = v.step;
    U.uTarget.value.set(v.target, v.radius, v.showTarget ? 1 : 0);
    const airH = Math.max(0, tree.y + P.base - groundH(tree.x)), flying = state === 'flight' || state === 'rolling' || state === 'sliding' || state === 'crashed' || state === 'planted' || state === 'result';
    U.uBlob.value.set(tree.x, (P.wide || 1) * v.boost * (1.05 + airH * 0.012), flying ? 0.42 / (1 + airH * 0.012) : 0);
    placeScenery(v, eye, half); placeObstacles(v.obs, time);

    // light rig follows the view; snapped to whole shadow texels so edges don't crawl
    const sh = sun.shadow.camera, sw = half * 1.25 + 4, texel = 2 * sw / sun.shadow.mapSize.x, cx = Math.round(eye.x / texel) * texel;
    sun.target.position.set(cx, groundH(v.camX) * 0.5, -6); sun.position.set(cx + sw * 1.05, sun.target.position.y + sw * 0.95, -6 + sw * 0.5); sun.target.updateMatrixWorld();
    sh.left = -sw; sh.right = sw; sh.top = sw; sh.bottom = -sw; sh.near = 1; sh.far = sw * 3.2 + 40; sh.updateProjectionMatrix(); sun.shadow.normalBias = texel * 1.2;

    // netting machine: recoils when it fires, and the netted tree strains inside it while charging
    const c = cannon.userData, aim = v.aimDeg * Math.PI / 180, charging = state === 'charging';
    if (state === 'flight' && lastState !== 'flight') { muzzleKick = 1; squashV = 9; }
    muzzleKick *= Math.exp(-dt * 7);
    const back = -muzzleKick * 0.45; c.barrel.position.set(Math.cos(aim) * back, 2.4 + Math.sin(aim) * back, 0);
    c.barrel.rotation.z = aim + (charging ? Math.sin(time * 70) * 0.012 * v.power : 0); c.muzzle.scale.setScalar(1 + muzzleKick * 0.35 + (charging ? v.power * 0.12 : 0));
    cannon.position.x = -muzzleKick * 0.35; for (const w of c.wheels) w.rotation.z = muzzleKick * 0.7;

    // whatever is being fired: squeezed into the net, then it springs open in the air
    const loaded = state === 'aim' || charging || state === 'menu', tight = Math.min(1, 0.42 / (P.wide || 0.95));
    if (loaded) { squash = tight; squashV = 0; } else { squashV += ((1 - squash) * 260 - squashV * 13) * Math.min(dt, 0.03); squash = clamp(squash + squashV * Math.min(dt, 0.03), 0.2, 1.35); }
    for (const key in things) things[key].visible = key === v.thing;
    const th = things[v.thing], data = v.thing === 'spruce' ? th.children[0].userData : th.userData;
    holder.position.set(tree.x, tree.y, 0); holder.rotation.z = -tree.th; holder.scale.set(squash * v.boost, v.boost * (loaded ? 1 : 1 + (1 - squash) * 0.25), squash * v.boost);
    const spinning = state === 'flight' ? Math.sin(time * 3.1) * 0.45 : state === 'result' && v.mood === 'happy' ? Math.sin(time * 1.6) * 0.3 : -0.12;
    yaw = mix(yaw, v.thing === 'wreath' && state === 'rolling' ? 0 : spinning, Math.min(1, dt * 6)); spin.rotation.y = yaw;
    flat = mix(flat, v.thing === 'wreath' && v.mood === 'crash' ? 1 : 0, Math.min(1, dt * 6)); spin.rotation.x = 0; holder.rotation.y = 0;
    if (flat > 0.01) { holder.rotation.set(-1.35 * flat, 0, -tree.th, 'XYZ'); holder.position.y -= 0.55 * flat; }
    const cs = Math.cos(tree.th), sn = Math.sin(tree.th), lx = cs * tree.vx - sn * tree.vy, ly = sn * tree.vx + cs * tree.vy, ll = Math.hypot(lx, ly) || 1;
    data.face.userData.set(v.mood, lx / ll, ly / ll);
    data.lights.forEach((m, i) => { m.emissiveIntensity = (0.12 + night * (0.9 + 0.7 * Math.sin(time * 3.8 + i * 1.7))) * flash; });
    if (data.gold) data.gold.emissiveIntensity = (0.25 + night * 0.9) * flash;
    if (data.vinyl) for (const m of data.vinyl) m.emissiveIntensity = night * 0.35;
    if (data.arms) { const flap = state === 'flight' ? Math.sin(time * 14) * 0.9 : v.mood === 'happy' ? 1.9 + Math.sin(time * 5) * 0.3 : 0.2; for (const a of data.arms) { a.rotation.z = a.userData.s * (0.4 + flap); a.rotation.x = state === 'flight' ? Math.cos(time * 11) * 0.4 : 0; } }
    if (data.stick) data.stick.visible = !tree.snapped;
    if (data.flame) { data.flame.visible = !!tree.burning; data.flame.scale.set(1, 1 + Math.sin(time * 40) * 0.15 + Math.random() * 0.15, 1); }
    const hy = (P.tip + P.base) / 2 * v.boost, hx = tree.x + sn * hy, hyy = tree.y + cs * hy;
    halo.position.set(hx, hyy, -1.2 * v.boost); halo.scale.setScalar((P.tip - P.base) * 2.1 * v.boost); halo.material.opacity = night * (loaded ? 0.12 : 0.4);
    treeLight.position.set(tree.x + sn * P.base * (tree.burning ? 1.6 : 0), tree.y + (tree.burning ? cs * P.base * 1.6 : 0.6), 2.2); treeLight.color.set(tree.burning ? 0xff8a3c : 0xffc36b); treeLight.intensity = (tree.burning ? 60 : loaded ? 6 * night : 30 * night) * flash;
    heap.visible = v.stuck;
    if (v.stuck) { const w = 0.62 * (v.thing === 'spruce' ? 1.8 : v.thing === 'sprout' ? 0.55 : 1) * v.boost; heap.position.set(tree.plantX, groundH(tree.plantX) - 0.03, 0); heap.scale.set(w, 0.26 * v.boost, w); heap.rotation.z = tree.plantSlope; }

    // target
    target.visible = v.showTarget; targetGlow.visible = v.showTarget && night > 0;
    if (v.showTarget) {
      const ty = groundH(v.target); target.position.set(v.target, ty, -1.7); target.scale.setScalar(big); target.rotation.set(0, 0, 0);
      if (v.bullFall >= 0) {   // bullseye: wobble, then topple away from the cannon and bounce
        const t = Math.max(0, v.bullFall - 0.15), f = Math.min(1, (t / 0.5) ** 2), rest = Math.PI / 2 - Math.atan(groundSlope(v.target)) - 0.24;
        target.rotation.z = -(rest * f + (t === 0 ? Math.sin(v.bullFall * 60) * 0.04 : 0) + (f === 1 ? -0.14 * Math.sin((t - 0.5) * 14) * Math.exp(-(t - 0.5) * 6) : 0));
      }
      const a = -target.rotation.z; targetGlow.position.set(v.target + Math.sin(a) * 4.58 * big, ty + Math.cos(a) * 4.58 * big, -2.6); targetGlow.scale.setScalar(8.5 * big); targetGlow.material.opacity = night * 0.4;
    }
    // distance markers
    let pi = 0, fi = 0; const mk = Math.min(big, 4);
    for (let m = Math.max(v.step, Math.ceil(view.left / v.step) * v.step); m <= view.right + v.step; m += v.step) {
      if (m % 50 === 0 && fi < flags.length) { const f = flags[fi], gy = groundH(m); f.visible = true; f.position.set(m, gy, -2.9); f.scale.setScalar(mk); f.userData.wave(time + m, v.wind); f.userData.lamp.emissiveIntensity = 0.1 + night * 2; const g = flagGlow[fi++]; g.visible = night > 0; g.position.set(m, gy + 1.65 * mk, -2.8); g.scale.setScalar(2.4 * mk); g.material.opacity = night * 0.7; }
      else if (m % 50 && pi < posts.length) { const p = posts[pi++]; p.visible = true; p.position.set(m, groundH(m), -2.9); p.scale.setScalar(mk); }
    }
    for (; pi < posts.length; pi++) posts[pi].visible = false; for (; fi < flags.length; fi++) flags[fi].visible = flagGlow[fi].visible = false;
    bestFlag.visible = v.best !== null; if (v.best !== null) { bestFlag.position.set(v.best, groundH(v.best), -1.9); bestFlag.scale.setScalar(Math.min(big, 4)); bestFlag.userData.wave(time, v.wind); }

    // trails, aim guide, puffs of snow and smoke
    trailDots.count = guide.count = puffs.count = 0;
    trailDots.material.emissive.set(night > 0.5 ? 0x555555 : 0);
    const tr = (pts, r, faint) => { for (let i = 0; i < pts.length; i += 2) { const p = pts[i]; dot(trailDots, p.x, p.y, faint ? -1.5 : -0.6, Math.max(r, (faint ? 1.6 : 2.6) / v.scale), night > 0.5 ? M.BULB[(i / 2) % 5] : faint ? 0xb9d3ea : 0xffffff); } };
    tr(v.lastTrail, 0.06, true); tr(v.trail, 0.1);
    if (state === 'aim' || charging) for (let i = 0; i < 6; i++) { const d = 2.5 + i * 0.75 + (time * 0.9 % 0.75), r = 0.17 * (1 - i / 9); dot(guide, Math.cos(aim) * d, 2.4 + Math.sin(aim) * d, 0, r, 0xffd166); }
    for (const p of v.particles) { p.z ??= (Math.random() - 0.5) * 2; const a = p.life / p.max; dot(puffs, p.x, p.y, p.z * (1.6 - a) * 1.4, p.r * (1.5 - a) * smooth(0, 0.35, a), p.c); }
    for (const m of [trailDots, guide, puffs]) flush(m);

    // weather
    const deep = vh * 1.6, frontZ = eye.z * 0.55; flakeU.uBox.value.set(half * 2.6, vh * 1.5, deep + frontZ); flakeU.uCorner.value.set(eye.x - half * 1.3, view.bottom - vh * 0.2, -deep);
    flakeU.uDrift.value.x += v.wind * 0.55 * dt; flakeU.uDrift.value.y += 3.1 * dt; flakeU.uSize.value = 5.5 * ratio * clamp(v.H / 760, 0.7, 1.4); flakeU.uEyeZ.value = eye.z; fl.setDrawRange(0, Math.min(FLAKES, v.snow | 0));

    lastState = state;
    renderer.render(scene, camera);
  }
  return { render, project, laneFront: LANE_FRONT + lip, get info() { return { ...renderer.info.render, ratio }; } };
}
