import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const $ = id => document.getElementById(id);
const hx = s => parseInt(s.slice(1), 16);
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
let loadDone = 0, loadTotal = 1;
function setLoad(text, frac) { const t = $('loadText'); if (t) t.textContent = text; if (frac != null && $('loadFill')) $('loadFill').style.width = Math.round(frac * 100) + '%'; }
function step() { loadDone++; const f = 0.1 + 0.9 * Math.min(1, loadDone / loadTotal); setLoad('Loading ' + Math.round(f * 100) + '%', f); }
function loadFail(what) { const l = $('loading'); l.classList.add('err'); l.innerHTML = '<div><b>The model could not load.</b></div><div>' + what + '</div><div><button class="btn" onclick="location.reload()">Try again</button></div>'; throw new Error(what); }
async function fetchBuf(url, tries = 3) {
  for (let k = 0; k < tries; k++) {
    try { const r = await fetch(url); if (r.ok) return await r.arrayBuffer(); if (r.status === 404) break; } catch (e) { /* retry */ }
    await new Promise(r => setTimeout(r, 400 * (k + 1)));
  }
  throw new Error('could not load ' + url);
}
async function pool(items, n, fn) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const k = next++; out[k] = await fn(items[k]); } }));
  return out;
}
const loadScript = src => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = /bookmarks\.js$|tours/i.test(src) ? src + '?v=' + Date.now() : src; s.onload = ok; s.onerror = () => bad(new Error(src)); document.head.appendChild(s); });
let AREA = (/^[a-z0-9-]{1,32}$/.exec(new URLSearchParams(location.search).get('area') || '') || ['lve'])[0];
const PROPOSED = { v: 0, polys: [] };
function addProposed(ring) { const xs = ring.map(q => q[0]), ys = ring.map(q => q[1]); PROPOSED.polys.push({ ring, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }); }
function onProposed(x, y) { for (const p of PROPOSED.polys) if (x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1 && inRing(x, y, p.ring)) return true; return false; }
const getMan = a => fetch('areas/' + a + '/manifest.json').then(r => r.ok ? r.json() : null).catch(() => null);
let MAN = await getMan(AREA);
if (!MAN && AREA !== 'lve') { AREA = 'lve'; MAN = await getMan(AREA); }
if (!MAN) loadFail('The area description (manifest) is missing.');
const COL = MAN.colors, C3A = hx(COL.route3a), CEX = hx(COL.existing), TILES = MAN.data.tiles;
document.querySelector('h1').textContent = MAN.title; $('updated').textContent = MAN.updated;
if (MAN.view_labels) {
  document.querySelectorAll('.views button[data-v]').forEach(b => { if (MAN.view_labels[b.dataset.v]) b.textContent = MAN.view_labels[b.dataset.v]; });
  const g = document.querySelector('.views[role=group]'); if (g) g.setAttribute('aria-label', MAN.view_labels.existing + ' or ' + MAN.view_labels.approved);
  const fl = document.querySelector('label[for=flyAuto], #flyAuto')?.closest('label'); if (fl) fl.lastChild.textContent = 'Switch ' + MAN.view_labels.existing + ' and ' + MAN.view_labels.approved + ' while flying';
}
for (const [id, key] of [['hSlider', 'height'], ['sSlider', 'sag'], ['gSlider', 'growth']]) { const e = $(id), c = MAN.sliders[key]; e.min = c.min; e.max = c.max; e.step = c.step; e.value = c.default; }
document.querySelectorAll('[data-ecat]').forEach(c => { c.parentElement.querySelector('.sw').style.background = COL.areas[c.dataset.ecat]; });
for (let k = 0; k < MAN.data.scripts.length; k++) {
  await loadScript(MAN.data.scripts[k]).catch(e => loadFail('A data file did not arrive (' + e.message.split('/').pop() + ').'));
  setLoad('Loading ' + Math.round((k + 1) / MAN.data.scripts.length * 10) + '%', (k + 1) / MAN.data.scripts.length * 0.1);
}
if (!window.SCENE || !window.EXTRAS || !EXTRAS.aws_plan) loadFail('The scene data is incomplete.');
EXTRAS.other_height_ft = MAN.other_height_ft;
for (const e of EXTRAS.easements) if (MAN.acres_override[e.mcpi]) e.acres = MAN.acres_override[e.mcpi];
loadTotal = SCENE.tiles.length * 2;
function tilesNearestFirst(tiles) {
  const b = (window.BOOKMARKS || [])[0], c = b && (b.spot || b.t) || [0, 0];
  return tiles.slice().sort((p, q) => Math.hypot(p.x0 + p.size / 2 - c[0], p.y0 - p.size / 2 - c[1]) - Math.hypot(q.x0 + q.size / 2 - c[0], q.y0 - q.size / 2 - c[1]));
}

const S = window.SCENE, FT = 0.3048;
const wrap = document.getElementById('wrap');
const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; wrap.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfd3e6); scene.fog = new THREE.Fog(0xbfd3e6, 2500, 8000);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.5, 9000);
const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }; controls.screenSpacePanning = false;
scene.add(new THREE.HemisphereLight(0xffffff, 0x556644, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300, near: 10, far: 1600 });
scene.add(sun, sun.target);

const Z0 = Math.min(...S.tiles.map(t => t.zmin));
const W = (x, y, z) => new THREE.Vector3(x, z - Z0, -y);

const loader = new THREE.TextureLoader();
const tileData = {};
const tileMats = [];
const TILE_BY_ID = Object.fromEntries(S.tiles.map(t => [t.id, t]));
const tileKey = (x, y) => TILE_BY_ID[Math.floor((x + S.origin_utm[0]) / 500) + '_' + Math.floor((y + S.origin_utm[1]) / 500)];
function groundZ(x, y) {
  const t = tileKey(x, y); if (!t) return Z0;
  const h = tileData[t.id].h, n = t.n, d = t.size / (n - 1);
  const fx = (x - t.x0) / d, fy = (t.y0 - y) / d;
  const i = Math.max(0, Math.min(n - 2, Math.floor(fx))), j = Math.max(0, Math.min(n - 2, Math.floor(fy)));
  const u = Math.min(1, Math.max(0, fx - i)), v = Math.min(1, Math.max(0, fy - j));
  const H = (a, b) => h[b * n + a];
  return (H(i, j) * (1 - u) + H(i + 1, j) * u) * (1 - v) + (H(i, j + 1) * (1 - u) + H(i + 1, j + 1) * u) * v;
}
const EAS_COL = Object.fromEntries(Object.entries(COL.areas).map(([k, v]) => [k, hx(v)]));
const EASE = EXTRAS.easements;
const easMats = Object.fromEntries(Object.entries(EAS_COL).map(([k, c]) => [k, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })]));
const easGroup = new THREE.Group(); easGroup.visible = false;
const easByCat = { 1: [], 2: [], 3: [], 4: [], 5: [] };
const tileObj = {};
async function loadTexAsync(f) { const x = await loader.loadAsync(TILES + f); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; return x; }
function loadTex(f) { const x = loader.load(TILES + f); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; return x; }
function applyTextures() {
  const show = typeof view !== 'undefined' && view !== 'existing';
  for (const o of Object.values(tileObj)) { const set = o.hi || o.lo, tx = show && set.b ? set.b : set.a; if (o.m.map !== tx) { o.m.map = tx; o.m.needsUpdate = true; } }
}
const waterMat = new THREE.MeshPhongMaterial({ color: 0x3f6f8c, specular: 0x1c2a33, shininess: 20, transparent: true, opacity: 0.92 });
const FAILED = [], TILE_ORDER = Object.fromEntries(S.tiles.map((t, k) => [t.id, k]));
await pool(tilesNearestFirst(S.tiles), 8, async t => { try {
  const [hb, wb, eb] = await Promise.all(['_h.bin', '_w.bin', '_e3.bin'].map(x => fetchBuf(TILES + t.id + x)));
  const h = new Float32Array(hb), w = new Uint8Array(wb), e = new Uint8Array(eb); tileData[t.id] = { h };
  const g = new THREE.PlaneGeometry(t.size, t.size, t.n - 1, t.n - 1); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, d = t.size / (t.n - 1);
  for (let k = 0; k < p.count; k++) { const i = k % t.n, j = Math.floor(k / t.n); p.setXYZ(k, t.x0 + i * d, h[k] - Z0, -(t.y0 - j * d)); }
  g.computeVertexNormals();
  const lo = { a: await loadTexAsync(t.id + '_a_lo.jpg'), b: t.cleared ? await loadTexAsync(t.id + '_b_lo.jpg') : null };
  const m = new THREE.MeshLambertMaterial({ map: lo.a });
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; scene.add(mesh);
  tileObj[t.id] = { t, m, mesh, lo, hi: null, trees: null, treesLoading: false, cx: t.x0 + t.size / 2, cy: t.y0 - t.size / 2, seed: TILE_ORDER[t.id] * 7919 };
  const idx = g.index.array, keep = [];
  for (let k = 0; k < idx.length; k += 3) if (w[idx[k]] + w[idx[k + 1]] + w[idx[k + 2]] >= 2) keep.push(idx[k], idx[k + 1], idx[k + 2]);
  if (keep.length) {
    const wp = p.array.slice(); for (let k = 1; k < wp.length; k += 3) wp[k] += 0.3;
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(wp, 3)); wg.setIndex(keep); wg.computeVertexNormals();
    const wm = new THREE.Mesh(wg, waterMat); wm.receiveShadow = true; scene.add(wm);
  }
  for (const cat of [1, 2, 3, 4, 5]) {
    const ek = [];
    for (let k = 0; k < idx.length; k += 3) if (e[idx[k]] === cat && e[idx[k + 1]] === cat && e[idx[k + 2]] === cat) ek.push(idx[k], idx[k + 1], idx[k + 2]);
    if (!ek.length) continue;
    const ep = p.array.slice(); for (let k = 1; k < ep.length; k += 3) ep[k] += 0.6;
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(ep, 3)); eg.setIndex(ek);
    const em = new THREE.Mesh(eg, easMats[cat]); em.renderOrder = 2; easGroup.add(em); easByCat[cat].push(em);
  }
  } catch (err) { console.warn('tile failed', t.id, err); FAILED.push(t.id); delete TILE_BY_ID[t.id]; delete tileData[t.id]; }
  step();
});
S.tiles = S.tiles.filter(t => TILE_BY_ID[t.id]);
scene.add(easGroup);

{ const g = new THREE.PlaneGeometry(20000, 20000); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0x9aa48a })); m.position.y = -1.5; m.receiveShadow = true; scene.add(m); }

function drape(pts, color, opts = {}) {
  const lift = opts.lift || 0.5, runs = [[]];
  const push = (x, y) => { if (tileKey(x, y)) runs[runs.length - 1].push(W(x, y, groundZ(x, y) + lift)); else if (runs[runs.length - 1].length) runs.push([]); };
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k], b = pts[k + 1], n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3));
    for (let s = 0; s < n; s++) push(a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n);
  }
  const l = pts[pts.length - 1]; push(l[0], l[1]);
  const grp = new THREE.Group();
  for (const v of runs) {
    if (v.length < 2) continue;
    const m = opts.dashed ? new THREE.LineDashedMaterial({ color, dashSize: opts.dash ? opts.dash[0] : 5, gapSize: opts.dash ? opts.dash[1] : 4 })
      : new THREE.LineBasicMaterial({ color, depthTest: opts.depthTest !== false, transparent: !!opts.opacity, opacity: opts.opacity || 1 });
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(v), m); if (opts.dashed) line.computeLineDistances();
    if (opts.depthTest === false) line.renderOrder = 10;
    grp.add(line);
  }
  return grp;
}
const clearEdge = drape(S.clear_poly, C3A, { dashed: true }); scene.add(clearEdge);
const domRow = drape(S.dominion_row, C3A, { dashed: true, dash: [1.5, 2.5] }); domRow.visible = false; scene.add(domRow);
const streamHi = new THREE.Group(); S.streams.forEach(st => streamHi.add(drape(st.p, hx(COL.water), { lift: 1, depthTest: false, opacity: 0.85 }))); scene.add(streamHi);
S.power_lines.forEach(l => scene.add(drape(l.p, CEX, { dashed: true })));

const ROUTE_COL = Object.fromEntries(Object.entries(COL.routes).map(([k, v]) => [k, hx(v)]));
{ const R0 = { ...S.routes, ...(EXTRAS.extra_routes || {}) };
  const longPiece = P => { const segs = [[P[0]]]; for (let i = 1; i < P.length; i++) { if (Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) > 3000) segs.push([]); segs[segs.length - 1].push(P[i]); }
    return segs.reduce((a, b) => b.length > a.length ? b : a); };
  S.routes = Object.fromEntries(['Route 1', 'Route 1F', 'Route 2', 'Route 3', 'Route 4', 'Route 5', 'Route 3A'].filter(k => R0[k]).map(k => [k, longPiece(R0[k])])); }
function ribbon(pts, width, color, dashed) {
  const pos = [], idx = [], dense = [];
  for (let k = 0; k < pts.length - 1; k++) { const a = pts[k], b = pts[k + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
    for (let s = 0; s < n; s++) dense.push([a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n]); }
  dense.push(pts[pts.length - 1]);
  let runStart = true;
  for (let k = 0; k < dense.length; k++) {
    const [x, y] = dense[k]; if (!tileKey(x, y)) { runStart = true; continue; }
    const a = dense[Math.max(0, k - 1)], b = dense[Math.min(dense.length - 1, k + 1)], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L * width / 2, ny = dx / L * width / 2, z = groundZ(x, y) + 0.9;
    const v = pos.length / 3; pos.push(...W(x + nx, y + ny, z).toArray(), ...W(x - nx, y - ny, z).toArray());
    if (!runStart && !(dashed && (k >> 2) % 2)) idx.push(v - 2, v - 1, v, v - 1, v + 1, v);
    runStart = false;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 }));
}
let parcelLines = null;
async function buildParcels() {
  const PARCELS = await fetch(MAN.data.parcels).then(r => r.json());
  const v = [];
  for (const r of PARCELS) for (let k = 0; k < r.length - 1; k++) {
    const a = r[k], b = r[k + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
    for (let s = 0; s < n; s++) { const x0 = a[0] + (b[0] - a[0]) * s / n, y0 = a[1] + (b[1] - a[1]) * s / n, x1 = a[0] + (b[0] - a[0]) * (s + 1) / n, y1 = a[1] + (b[1] - a[1]) * (s + 1) / n;
      if (!tileKey(x0, y0) || !tileKey(x1, y1)) continue;
      v.push(W(x0, y0, groundZ(x0, y0) + 0.7), W(x1, y1, groundZ(x1, y1) + 0.7)); } }
  parcelLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(v), new THREE.LineBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0.9 }));
  parcelLines.renderOrder = 4; scene.add(parcelLines);
}
const routeMeshes = {};
for (const [k, pts] of Object.entries(S.routes)) { const m = ribbon(pts, 7, ROUTE_COL[k], k !== 'Route 3A'); m.visible = false; m.renderOrder = 5; scene.add(m); routeMeshes[k] = m; }

const pickMeshes = [];
const ALLB = (await pool(S.tiles, 8, t => fetch(TILES + t.id + '_bld.json').then(r => r.ok ? r.json() : []).catch(() => []).then(v => (step(), v)))).flat();
setLoad('Building the scene...');
const SCHOOLS = MAN.data.schools ? (await fetch(MAN.data.schools).then(r => r.ok ? r.json() : { schools: [] }).catch(() => ({ schools: [] }))).schools : [];
const isSchoolFp = b => { if (!SCHOOLS.length) return false; const r = b.r.slice(0, -1), cx = r.reduce((a, p) => a + p[0], 0) / r.length, cy = r.reduce((a, p) => a + p[1], 0) / r.length;
  return SCHOOLS.some(s => Math.hypot(s.centroid[0] - cx, s.centroid[1] - cy) < 3); };
await new Promise(r => setTimeout(r, 30));
{
  const wv = [], rv = [], awv = [];
  for (const b of ALLB) {
    if (b.aws && window.EXTRAS && EXTRAS.aws_plan) continue;
    if (isSchoolFp(b)) continue;
    if (b.aws) { const ring = b.r.slice(0, -1), n = ring.length;
      for (let k = 0; k < n; k++) { const a = ring[k], c = ring[(k + 1) % n]; awv.push(W(a[0], a[1], b.b), W(c[0], c[1], b.b), W(c[0], c[1], b.b + b.e), W(a[0], a[1], b.b), W(c[0], c[1], b.b + b.e), W(a[0], a[1], b.b + b.e)); }
      for (let k = 1; k < n - 1; k++) awv.push(W(ring[0][0], ring[0][1], b.b + b.e), W(ring[k][0], ring[k][1], b.b + b.e), W(ring[k + 1][0], ring[k + 1][1], b.b + b.e));
      continue; }
    const ring = b.r.slice(0, -1), n = ring.length; if (n < 3) continue;
    const cx = ring.reduce((s, p) => s + p[0], 0) / n, cy = ring.reduce((s, p) => s + p[1], 0) / n;
    const top = ring.map(p => [cx + (p[0] - cx) * 0.35, cy + (p[1] - cy) * 0.35]);
    for (let k = 0; k < n; k++) {
      const a = ring[k], c = ring[(k + 1) % n];
      const A0 = W(a[0], a[1], b.b), C0 = W(c[0], c[1], b.b), A1 = W(a[0], a[1], b.b + b.e), C1 = W(c[0], c[1], b.b + b.e);
      wv.push(A0, C0, C1, A0, C1, A1);
      const At = W(top[k][0], top[k][1], b.b + b.h), Ct = W(top[(k + 1) % n][0], top[(k + 1) % n][1], b.b + b.h);
      rv.push(A1, C1, Ct, A1, Ct, At);
    }
    for (let k = 1; k < n - 1; k++) rv.push(W(top[0][0], top[0][1], b.b + b.h), W(top[k][0], top[k][1], b.b + b.h), W(top[k + 1][0], top[k + 1][1], b.b + b.h));
  }
  const wg = new THREE.BufferGeometry().setFromPoints(wv); wg.computeVertexNormals();
  const rg = new THREE.BufferGeometry().setFromPoints(rv); rg.computeVertexNormals();
  const wm = new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ color: 0xd9d2c4, side: THREE.DoubleSide }));
  const rm = new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ color: 0x5b5f66, side: THREE.DoubleSide }));
  wm.castShadow = rm.castShadow = wm.receiveShadow = true; scene.add(wm, rm); pickMeshes.push(wm, rm);
  if (awv.length) { const ag = new THREE.BufferGeometry().setFromPoints(awv); ag.computeVertexNormals();
    const am = new THREE.Mesh(ag, new THREE.MeshLambertMaterial({ color: 0xc9ccd1, side: THREE.DoubleSide })); am.castShadow = am.receiveShadow = true; scene.add(am); pickMeshes.push(am); }
}
const awsPlan = (window.EXTRAS && EXTRAS.aws_plan) ? EXTRAS.aws_plan.buildings : [];
function dcWallTexture(stories) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const x = c.getContext('2d');
  x.fillStyle = '#d7dadd'; x.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 256; i += 64) { x.fillStyle = 'rgba(255,255,255,0.10)'; x.fillRect(i + 2, 0, 30, 512); }
  for (let i = 0; i <= 256; i += 32) { x.fillStyle = 'rgba(0,0,0,0.13)'; x.fillRect(i, 0, 2, 512); }
  x.fillStyle = '#8f969d'; x.fillRect(0, 26, 256, 34); for (let y = 28; y < 60; y += 4) { x.fillStyle = 'rgba(0,0,0,0.28)'; x.fillRect(0, y, 256, 1.5); }
  for (let k = 1; k < stories; k++) { const y = 512 - k * 512 / stories; x.fillStyle = 'rgba(0,0,0,0.14)'; x.fillRect(0, y, 256, 3); }
  x.fillStyle = '#b5babf'; x.fillRect(0, 0, 256, 9);
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const dcTex = { 1: dcWallTexture(1), 2: dcWallTexture(2), 3: dcWallTexture(3) };
const roofMat = new THREE.MeshLambertMaterial({ color: 0x6b7077 }), parapetMat = new THREE.MeshLambertMaterial({ color: 0x9ea3a8, side: THREE.DoubleSide });
const unitMat = new THREE.MeshLambertMaterial({ color: 0xc3c7cb }), genMat = new THREE.MeshLambertMaterial({ color: 0xeceeef }), stackMat = new THREE.MeshLambertMaterial({ color: 0x4f5359 });
const DC_GENS = { 'Building A': 29, 'Building B': 29, 'Building C': 29, 'Building D': 28 };
function dataCenter(b) {
  const ring = b.ring.slice(0, 4), gz = Math.min(...ring.map(p => groundZ(p[0], p[1]))), base = b.ffe_m != null ? b.ffe_m : gz;
  const H = b.height_ft * FT, top = base + H, roofZ = top - 1.2, st = Math.min(3, b.stories || 1);
  const pos = [], uv = []; let run = 0;
  for (let k = 0; k < 4; k++) { const a = ring[k], c = ring[(k + 1) % 4], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const P = [[a, gz - 1], [c, gz - 1], [c, top], [a, gz - 1], [c, top], [a, top]], U = [[run, gz - 1], [run + L, gz - 1], [run + L, top], [run, gz - 1], [run + L, top], [run, top]];
    for (let i = 0; i < 6; i++) { pos.push(...W(P[i][0][0], P[i][0][1], P[i][1]).toArray()); uv.push(U[i][0] / 16, Math.max(0, (U[i][1] - base) / H)); }
    run += L; }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); wg.computeVertexNormals();
  const wall = new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ map: dcTex[st], side: THREE.DoubleSide, emissive: 0x262626 })); wall.castShadow = wall.receiveShadow = true; wall.userData.aws = b; scene.add(wall); pickMeshes.push(wall);
  let i0 = 0; if (Math.hypot(ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]) < Math.hypot(ring[2][0] - ring[1][0], ring[2][1] - ring[1][1])) i0 = 1;
  const o = ring[i0], pu = ring[(i0 + 1) % 4], pv = ring[(i0 + 3) % 4];
  const Lu = Math.hypot(pu[0] - o[0], pu[1] - o[1]), Lv = Math.hypot(pv[0] - o[0], pv[1] - o[1]);
  const eu = [(pu[0] - o[0]) / Lu, (pu[1] - o[1]) / Lu], ev = [(pv[0] - o[0]) / Lv, (pv[1] - o[1]) / Lv], at = (u, v) => [o[0] + eu[0] * u + ev[0] * v, o[1] + eu[1] * u + ev[1] * v];
  const yaw = Math.atan2(eu[1], eu[0]);
  const rv = []; const R = [at(0.4, 0.4), at(Lu - 0.4, 0.4), at(Lu - 0.4, Lv - 0.4), at(0.4, Lv - 0.4)];
  rv.push(W(...R[0], roofZ), W(...R[1], roofZ), W(...R[2], roofZ), W(...R[0], roofZ), W(...R[2], roofZ), W(...R[3], roofZ));
  for (let k = 0; k < 4; k++) { const a = R[k], c = R[(k + 1) % 4]; rv.push(W(...a, roofZ), W(...c, roofZ), W(...c, top), W(...a, roofZ), W(...c, top), W(...a, top)); }
  for (let k = 0; k < 4; k++) { const a = ring[k], c = ring[(k + 1) % 4], A2 = R[k], C2 = R[(k + 1) % 4]; rv.push(W(...a, top), W(...c, top), W(...C2, top), W(...a, top), W(...C2, top), W(...A2, top)); }
  const rg = new THREE.BufferGeometry().setFromPoints(rv); rg.computeVertexNormals();
  const roofM = new THREE.Mesh(rg, [roofMat][0]); roofM.receiveShadow = true; roofM.userData.aws = b; scene.add(roofM); pickMeshes.push(roofM);
  if (DC_GENS[b.name]) {
    const ug = new THREE.BoxGeometry(4.5, 2.2, 3.6); ug.translate(0, 1.1, 0); const spots = [];
    for (let u = 9; u < Lu - 8; u += 9.5) for (let v = 8; v < Lv - 7; v += 8.5) spots.push(at(u, v));
    const im = new THREE.InstancedMesh(ug, unitMat, spots.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    spots.forEach((p, k) => { m4.compose(W(p[0], p[1], roofZ), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(k, m4); }); im.castShadow = true; scene.add(im);
    const n = DC_GENS[b.name], perSide = [Math.ceil(n / 2), Math.floor(n / 2)], gg = new THREE.BoxGeometry(12.2, 4.3, 3.0); gg.translate(0, 2.15, 0);
    const sg = new THREE.CylinderGeometry(0.35, 0.35, 3, 8); sg.translate(0, 5.8, 0);
    const gim = new THREE.InstancedMesh(gg, genMat, n), sim = new THREE.InstancedMesh(sg, stackMat, n); let k = 0;
    [[-8, 0], [Lv + 8, 1]].forEach(([v, side]) => { const cnt = perSide[side], step = (Lu - 12) / cnt;
      for (let j = 0; j < cnt; j++) { const p = at(6 + step * (j + 0.5), v), z = Math.max(groundZ(p[0], p[1]), base - 0.3);
        m4.compose(W(p[0], p[1], z), q, new THREE.Vector3(Math.min(1, (step - 1.2) / 12.2), 1, 1)); gim.setMatrixAt(k, m4); sim.setMatrixAt(k, m4); k++; } });
    gim.castShadow = true; scene.add(gim, sim);
  }
}
for (const b of awsPlan) {
  if (/^Building [A-E]$/.test(b.name)) { dataCenter(b); continue; }
  const ring = b.ring.slice(); if (ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
  const n = ring.length, gz = Math.min(...ring.map(p => groundZ(p[0], p[1]))), base = b.ffe_m != null ? b.ffe_m : gz, top = base + b.height_ft * FT, v = [];
  for (let k = 0; k < n; k++) { const a = ring[k], c = ring[(k + 1) % n]; v.push(W(a[0], a[1], gz - 1), W(c[0], c[1], gz - 1), W(c[0], c[1], top), W(a[0], a[1], gz - 1), W(c[0], c[1], top), W(a[0], a[1], top)); }
  for (const f of THREE.ShapeUtils.triangulateShape(ring.map(p => new THREE.Vector2(p[0], p[1])), [])) for (const i of f) v.push(W(ring[i][0], ring[i][1], top));
  const g = new THREE.BufferGeometry().setFromPoints(v); g.computeVertexNormals();
  const sub = b.name.startsWith('Northwoods Substation'), planned = b.kind === 'estimate' || !['Building A', 'Building B'].includes(b.name);
  const mat = sub ? new THREE.MeshLambertMaterial({ color: 0x7f8c99, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide })
    : new THREE.MeshLambertMaterial({ color: planned ? 0xe6d8bf : 0xc9ccd1, side: THREE.DoubleSide });
  const m = new THREE.Mesh(g, mat); m.castShadow = !sub; m.receiveShadow = true; m.userData.aws = b; scene.add(m); pickMeshes.push(m);
  if (sub) { const e = []; for (let k = 0; k < n; k++) { const a = ring[k], c = ring[(k + 1) % n]; e.push(W(a[0], a[1], top), W(c[0], c[1], top), W(a[0], a[1], gz), W(a[0], a[1], top)); }
    scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(e), new THREE.LineBasicMaterial({ color: 0xdfe6ee }))); }
}

function schoolTex(kind) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 1024; const x = c.getContext('2d');
  const PX = 64, Y = m => 1024 - m * PX;
  const brick = kind.startsWith('rlc') ? '#9b3f2e' : '#a2442f';
  x.fillStyle = brick; x.fillRect(0, 0, 512, 1024);
  for (let r = 0; r < 80; r++) { const y = 1024 - (r + 1) * 12.8, off = r % 2 ? 12.8 : 0;
    for (let b = -1; b < 22; b++) { const v = ((r * 31 + b * 17) % 9) / 9 - 0.5; x.fillStyle = 'rgba(' + (v > 0 ? '255,235,220,' : '40,10,0,') + Math.abs(v) * 0.16 + ')'; x.fillRect(b * 25.6 + off, y, 25.6, 12.8); }
    x.fillStyle = 'rgba(225,212,198,0.35)'; x.fillRect(0, y, 512, 1.4);
    for (let b = -1; b < 22; b++) x.fillRect(b * 25.6 + off, y, 1.4, 12.8); }
  const band = (m0, m1, col) => { x.fillStyle = col; x.fillRect(0, Y(m1), 512, (m1 - m0) * PX); };
  const win = (x0, m0, w, h, mull) => { x.fillStyle = '#e4e1da'; x.fillRect(x0 * PX - 3, Y(m0 + h) - 3, w * PX + 6, h * PX + 6);
    x.fillStyle = '#2c3a45'; x.fillRect(x0 * PX, Y(m0 + h), w * PX, h * PX); x.fillStyle = 'rgba(160,190,210,0.25)'; x.fillRect(x0 * PX, Y(m0 + h), w * PX, h * PX * 0.35);
    x.fillStyle = '#d6d8da'; for (let k = 1; k < mull; k++) x.fillRect(x0 * PX + k * w * PX / mull - 1.5, Y(m0 + h), 3, h * PX); };
  const stone = '#d9cbb4';
  if (kind === 'rrWing') { band(0, 0.6, stone); band(3.9, 4.15, stone);
    for (const m0 of [1.1, 5.0]) { win(0.8, m0, 2.6, 1.6, 3); win(4.6, m0, 2.6, 1.6, 3); } }
  else if (kind === 'rrTall') {
    x.fillStyle = stone; x.fillRect(1.2 * PX, Y(6.4), 6.8 * PX, 6.4 * PX);
    x.fillStyle = 'rgba(120,105,85,0.35)'; for (let k = 1; k < 4; k++) x.fillRect((1.2 + k * 1.7) * PX - 1, Y(6.4), 2, 6.4 * PX);
    for (const m of [2.1, 4.2]) x.fillRect(1.2 * PX, Y(m), 6.8 * PX, 2);
    band(6.4, 6.75, stone); band(0, 0.5, stone); }
  else if (kind === 'rrLow') { band(0, 0.6, stone); band(3.2, 3.45, stone); win(1.0, 1.0, 2.0, 1.5, 2); win(5.0, 1.0, 2.0, 1.5, 2); }
  else if (kind === 'rlcLow') { band(0, 0.35, '#7d3325');
    for (const x0 of [1.3, 5.3]) { win(x0, 0.9, 1.4, 1.8, 2); x.fillStyle = '#e8e2d6'; x.fillRect((x0 - 0.15) * PX, Y(2.95), 1.7 * PX, 0.22 * PX); } }
  else if (kind === 'rlcTall') { band(4.0, 4.3, '#f1efe9'); band(0, 0.35, '#7d3325'); }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const schoolMats = {}, schoolMat = k => schoolMats[k] || (schoolMats[k] = new THREE.MeshLambertMaterial({ map: schoolTex(k), side: THREE.DoubleSide }));
const schoolRoofMat = new THREE.MeshLambertMaterial({ color: 0xdde0e2, side: THREE.DoubleSide }), schoolRoofDark = new THREE.MeshLambertMaterial({ color: 0x2b2f35, side: THREE.DoubleSide }), copingMat = new THREE.MeshLambertMaterial({ color: 0xe9e7e2, side: THREE.DoubleSide });
const schoolUnitMat = new THREE.MeshLambertMaterial({ color: 0xbcc1c5 });
function schoolEntrance(s, e) {
  const rlc = e.style === 'rlc', ox = e.out[0], oy = e.out[1], at = (u, v) => [e.c[0] + ox * u - oy * v, e.c[1] + oy * u + ox * v];
  const g0 = groundZ(e.c[0], e.c[1]), eave = g0 + e.eave, ridge = g0 + e.ridge, hw = e.w / 2, hd = e.d / 2, g = new THREE.Group();
  const postMat = rlc ? new THREE.MeshLambertMaterial({ color: 0xf3f1ec }) : schoolMat('rrLow'), trim = rlc ? postMat : copingMat;
  const post = (u, v) => { const [px, py] = at(u, v), z0 = groundZ(px, py), H = eave - 0.7 - z0; if (H < 1) return;
    const m = new THREE.Mesh(rlc ? new THREE.CylinderGeometry(0.26, 0.3, H, 12) : new THREE.BoxGeometry(0.9, H, 0.9), postMat);
    m.position.copy(W(px, py, z0 + H / 2)); m.castShadow = true; g.add(m); };
  if (rlc) [-hw + 0.6, -hw / 3, hw / 3, hw - 0.6].forEach(v => post(hd - 0.6, v));
  else for (let u = hd - 0.6; u > hd - 13; u -= 4.5) { post(u, -hw + 0.6); post(u, hw - 0.6); }
  const band = new THREE.Mesh(new THREE.BoxGeometry(e.d, 0.7, e.w), trim); band.position.copy(W(e.c[0], e.c[1], eave - 0.35));
  band.rotation.y = Math.atan2(oy, ox); band.castShadow = true; g.add(band);
  const c0 = at(-hd, -hw), c1 = at(hd, -hw), c2 = at(hd, hw), c3 = at(-hd, hw), r0 = at(-hd, 0), r1 = at(hd, 0);
  const rv = [W(...c0, eave), W(...c1, eave), W(...r1, ridge), W(...c0, eave), W(...r1, ridge), W(...r0, ridge),
              W(...c3, eave), W(...r0, ridge), W(...r1, ridge), W(...c3, eave), W(...r1, ridge), W(...c2, eave)];
  const rg = new THREE.BufferGeometry().setFromPoints(rv); rg.computeVertexNormals();
  g.add(new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ color: rlc ? 0x6f5a45 : 0x8f979e, side: THREE.DoubleSide })));
  const pg = new THREE.BufferGeometry().setFromPoints([W(...c1, eave), W(...c2, eave), W(...r1, ridge)]); pg.computeVertexNormals();
  g.add(new THREE.Mesh(pg, new THREE.MeshLambertMaterial({ color: rlc ? 0xf3f1ec : 0xdedbd3, side: THREE.DoubleSide })));
  g.traverse(m => { if (m.isMesh) { m.receiveShadow = true; pickMeshes.push(m); } }); scene.add(g);
}
function schoolWalkway(s, w) {
  const r = w.ring, L01 = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]), L12 = Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]);
  const [a, b] = L01 >= L12 ? [r[0], r[1]] : [r[1], r[2]], L = Math.max(L01, L12), D = Math.min(L01, L12);
  const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, cx = r.reduce((t, q) => t + q[0], 0) / 4, cy = r.reduce((t, q) => t + q[1], 0) / 4;
  let vx = -uy, vy = ux; if ((cx - s.centroid[0]) * vx + (cy - s.centroid[1]) * vy < 0) { vx = -vx; vy = -vy; }
  const top = w.z != null ? w.z : s.base + w.h, g = new THREE.Group();
  const slab = new THREE.Mesh(new THREE.BoxGeometry(L, 0.5, D), copingMat); slab.position.copy(W(cx, cy, top - 0.25)); slab.rotation.y = Math.atan2(uy, ux);
  slab.castShadow = true; g.add(slab);
  const n = Math.max(2, Math.round(L / 6.5) + 1);
  for (let k = 0; k < n; k++) { const t = -L / 2 + 0.6 + k * (L - 1.2) / (n - 1), px = cx + ux * t + vx * (D / 2 - 0.6), py = cy + uy * t + vy * (D / 2 - 0.6);
    const z0 = groundZ(px, py), H = top - 0.5 - z0; if (H < 1) continue;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, H, 0.9), schoolMat('rrLow')); m.position.copy(W(px, py, z0 + H / 2)); m.rotation.y = Math.atan2(uy, ux); m.castShadow = true; g.add(m); }
  g.traverse(m => { if (m.isMesh) { m.receiveShadow = true; pickMeshes.push(m); } }); scene.add(g);
}
const onSchoolRoof = (x, y) => SCHOOLS.some(s => Math.hypot(x - s.centroid[0], y - s.centroid[1]) < 200 && s.parts.some(p => inRing(x, y, p.ring)));
for (const s of SCHOOLS) {
  const rlc = /Rosa Lee/.test(s.name);
  for (const p of s.parts) {
    const ring = p.ring.slice(); if (ring.length < 3) continue;
    if (p.canopy) continue;
    const kind = rlc ? (p.h >= 6.5 && p.area > 300 ? 'rlcTall' : 'rlcLow') : (p.h >= 10 ? 'rrTall' : p.h >= 7 ? 'rrWing' : 'rrLow');
    const top = p.z != null ? p.z : s.base + p.h, cop = top - 0.35, pos = [], uv = [], cp = []; let run = 0;
    for (let k = 0; k < ring.length; k++) { const a = ring[k], c = ring[(k + 1) % ring.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const za = Math.min(groundZ(a[0], a[1]), s.base) - 0.5, zc = Math.min(groundZ(c[0], c[1]), s.base) - 0.5;
      const P = [[a, za], [c, zc], [c, cop], [a, za], [c, cop], [a, cop]], U = [run, run + L, run + L, run, run + L, run];
      for (let i = 0; i < 6; i++) { pos.push(...W(P[i][0][0], P[i][0][1], P[i][1]).toArray()); uv.push(U[i] / 8, Math.max(0, (P[i][1] - s.base) / 16)); }
      cp.push(W(a[0], a[1], cop), W(c[0], c[1], cop), W(c[0], c[1], top), W(a[0], a[1], cop), W(c[0], c[1], top), W(a[0], a[1], top));
      run += L; }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); wg.computeVertexNormals();
    const wall = new THREE.Mesh(wg, schoolMat(kind)); wall.castShadow = wall.receiveShadow = true; scene.add(wall); pickMeshes.push(wall);
    const cg = new THREE.BufferGeometry().setFromPoints(cp); cg.computeVertexNormals(); scene.add(new THREE.Mesh(cg, copingMat));
    const rv = []; for (const f of THREE.ShapeUtils.triangulateShape(ring.map(q => new THREE.Vector2(q[0], q[1])), [])) for (const i of f) rv.push(W(ring[i][0], ring[i][1], top - 0.05));
    const rg = new THREE.BufferGeometry().setFromPoints(rv); rg.computeVertexNormals();
    const roof = new THREE.Mesh(rg, rlc ? schoolRoofDark : schoolRoofMat);
  }
  for (const e of s.entrances || []) schoolEntrance(s, e);
  for (const w of s.walkways || []) schoolWalkway(s, w);
  for (const m of s.monopoles || []) {
    const [x, y] = m.c, z = groundZ(x, y), H = m.h_ft * FT, mat = new THREE.MeshLambertMaterial({ color: 0x9da3a8 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.9, H, 12), mat); pole.position.copy(W(x, y, z + H / 2)); pole.castShadow = true; scene.add(pole); pickMeshes.push(pole);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.3, 16), mat); ring.position.copy(W(x, y, z + H - 2.5)); scene.add(ring);
    for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2, pa = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.4, 0.15), mat); pa.position.copy(W(x + Math.cos(a) * 2.6, y + Math.sin(a) * 2.6, z + H - 2.5)); pa.rotation.y = -a; scene.add(pa); }
  }
  for (const u of s.units) { const h = Math.max(0.8, u.h1 - u.h0); if (h > 6) continue;
    const m = new THREE.Mesh(new THREE.BoxGeometry(u.w, h, u.l), schoolUnitMat); m.position.copy(W(u.c[0], u.c[1], (u.g != null ? u.g : s.base) + u.h0 + h / 2)); m.rotation.y = u.yaw; m.castShadow = true; scene.add(m); }
}

const MARS = MAN.data.mars ? (await fetch(MAN.data.mars).then(r => r.ok ? r.json() : null).catch(() => null)) : null;
const onMarsYard = (x, y) => !!MARS && inRingM(x, y, MARS.fence);
function inRingM(x, y, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
if (MARS) {
  const g = new THREE.Group(); scene.add(g);
  const steel = new THREE.MeshLambertMaterial({ color: 0xc4c8cb }), dark = new THREE.MeshLambertMaterial({ color: 0x4a3628 }), ins = new THREE.MeshLambertMaterial({ color: 0x6e6a62 });
  const gravel = new THREE.MeshLambertMaterial({ color: 0xb8b4ab, side: THREE.DoubleSide }), chain = new THREE.MeshLambertMaterial({ color: 0x9aa0a4, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  const ax = MARS.axis[0], ay = MARS.axis[1], vx = -ay, vy = ax, yaw = Math.atan2(ay, ax);
  { const v = []; const r = MARS.fence; const tri = THREE.ShapeUtils.triangulateShape(r.map(p => new THREE.Vector2(p[0], p[1])), []);
    const xs = r.map(p => p[0]), ys = r.map(p => p[1]);
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 4) for (let y = Math.min(...ys); y < Math.max(...ys); y += 4) {
      const q = [[x, y], [x + 4, y], [x + 4, y + 4], [x, y + 4]]; if (!q.every(p => onMarsYard(p[0], p[1]))) continue;
      const P = q.map(p => W(p[0], p[1], groundZ(p[0], p[1]) + 0.08)); v.push(P[0], P[1], P[2], P[0], P[2], P[3]); }
    const geo = new THREE.BufferGeometry().setFromPoints(v); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, gravel); m.receiveShadow = true; g.add(m); pickMeshes.push(m); void tri; }
  { const h = MARS.fence_h_ft * FT, r = MARS.fence, wv = [], rail = [];
    for (let k = 0; k < r.length; k++) { const a = r[k], b = r[(k + 1) % r.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4);
      for (let s = 0; s < n; s++) { const p0 = [a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n], p1 = [a[0] + (b[0] - a[0]) * (s + 1) / n, a[1] + (b[1] - a[1]) * (s + 1) / n];
        const z0 = groundZ(...p0), z1 = groundZ(...p1); wv.push(W(...p0, z0), W(...p1, z1), W(...p1, z1 + h), W(...p0, z0), W(...p1, z1 + h), W(...p0, z0 + h)); rail.push(W(...p0, z0 + h), W(...p1, z1 + h)); } }
    const wg = new THREE.BufferGeometry().setFromPoints(wv); wg.computeVertexNormals(); g.add(new THREE.Mesh(wg, chain));
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(rail), new THREE.LineBasicMaterial({ color: 0x8a9094 }))); }
  const box = (ring, hft, wall, roof) => { const z0 = Math.min(...ring.map(p => groundZ(p[0], p[1]))), top = z0 + hft * FT, wv = [], rv = [];
    for (let k = 0; k < ring.length; k++) { const a = ring[k], b = ring[(k + 1) % ring.length]; wv.push(W(...a, z0 - 0.5), W(...b, z0 - 0.5), W(...b, top), W(...a, z0 - 0.5), W(...b, top), W(...a, top)); }
    rv.push(W(...ring[0], top), W(...ring[1], top), W(...ring[2], top), W(...ring[0], top), W(...ring[2], top), W(...ring[3], top));
    for (const [v, mat] of [[wv, wall], [rv, roof]]) { const geo = new THREE.BufferGeometry().setFromPoints(v); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); pickMeshes.push(m); } };
  const hallWall = new THREE.MeshLambertMaterial({ color: 0xd5d6d3, side: THREE.DoubleSide }), roofW = new THREE.MeshLambertMaterial({ color: 0xf2f2f0, side: THREE.DoubleSide }), beige = new THREE.MeshLambertMaterial({ color: 0xcdc3ad, side: THREE.DoubleSide });
  for (const r of MARS.halls) box(r, MARS.hall_h_ft, hallWall, roofW);
  for (const r of MARS.small) box(r, MARS.small_h_ft, beige, roofW);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), one = new THREE.Vector3(1, 1, 1);
  const inst = (geo, mat, list) => { const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); list.forEach(([p, qq, sc], k) => { m4.compose(p, qq || q, sc || one); im.setMatrixAt(k, m4); }); im.count = list.length; im.castShadow = true; g.add(im); return im; };
  const H = MARS.gantry_h_ft * FT, BUS = MARS.bus_h_ft * FT, half = 6;
  const legs = [], beams = [], bus = [], strings = [];
  for (const [x, y] of MARS.gantries) { const z = groundZ(x, y);
    for (const s of [-1, 1]) legs.push([W(x + vx * half * s, y + vy * half * s, z + H / 2)]);
    beams.push([W(x, y, z + H - 0.4)]);
    for (const s of [-1, 0, 1]) { strings.push([W(x + vx * 3.5 * s, y + vy * 3.5 * s, z + H - 2)]); bus.push([W(x + ax * 9 + vx * 3.5 * s, y + ay * 9 + vy * 3.5 * s, z + BUS)]); } }
  inst(new THREE.BoxGeometry(0.45, H, 0.45), steel, legs);
  inst(new THREE.BoxGeometry(0.5, 0.8, 2 * half + 0.6), steel, beams);
  inst(new THREE.CylinderGeometry(0.14, 0.14, 18, 8).rotateZ(Math.PI / 2), steel, bus);
  inst(new THREE.CylinderGeometry(0.18, 0.18, 3, 8), ins, strings);
  const brk = [], cols = [];
  for (const [x, y] of MARS.breakers) { const z = groundZ(x, y), bh = MARS.breaker_h_ft * FT;
    brk.push([W(x, y, z + bh * 0.45)]);
    for (const s of [-1, 0, 1]) cols.push([W(x + vx * 3.5 * s, y + vy * 3.5 * s, z + bh * 0.75)]); }
  inst(new THREE.BoxGeometry(3.2, 2.2, 8.5), steel, brk);
  inst(new THREE.CylinderGeometry(0.22, 0.3, 3.2, 10), ins, cols);
  { const ph = MARS.pole_h_ft * FT;
    for (const [x, y] of MARS.poles) { const z = groundZ(x, y); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.95, ph, 12), dark); m.position.copy(W(x, y, z + ph / 2)); m.castShadow = true; g.add(m);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 9), dark); arm.position.copy(W(x, y, z + ph - 3)); arm.quaternion.copy(q); g.add(arm); } }
  g.traverse(o => { if (o.isMesh) o.userData.mars = true; });
  { const c = MARS.fence.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]); window.MARS_LABEL = { text: 'Mars Substation', p: W(c[0], c[1], groundZ(c[0], c[1]) + MARS.pole_h_ft * FT + 8), school: true }; }
}

const MFD = MAN.data.moorefield ? (await fetch(MAN.data.moorefield).then(r => r.ok ? r.json() : null).catch(() => null)) : null;
window.MFB = MFD ? MFD.buildings : null; window.MF_ON = !!MFD;
const MFG = new THREE.Group(); scene.add(MFG);
function inRingMF(x, y, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
if (MFD) {
  const mats = {
    planned: new THREE.MeshLambertMaterial({ color: 0xd8d2c8, side: THREE.DoubleSide }),
    estimate: new THREE.MeshLambertMaterial({ color: 0xc3ccd6, side: THREE.DoubleSide }),
    built: new THREE.MeshLambertMaterial({ color: 0xe9e6df, side: THREE.DoubleSide }),
    'under construction': new THREE.MeshLambertMaterial({ color: 0xd9cfbd, side: THREE.DoubleSide }),
    roof: new THREE.MeshLambertMaterial({ color: 0xeeece8, side: THREE.DoubleSide }),
    garage: new THREE.MeshLambertMaterial({ color: 0xb9b7b2, side: THREE.DoubleSide }),
    road: new THREE.MeshLambertMaterial({ color: 0x5a5d61, side: THREE.DoubleSide })
  };
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x6d6a64, transparent: true, opacity: 0.45 });
  const tex = (draw, w = 64, h = 64) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; return t; };
  const FACADE = {
    res: { bay: 3.4, fl: 3.35, t: tex((g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#5e6d7a'; g.fillRect(16, 16, 32, 30); g.fillStyle = '#8796a2'; g.fillRect(16, 16, 32, 6); g.fillStyle = '#ececec'; g.fillRect(14, 46, 36, 4); g.fillStyle = '#ffffff'; g.fillRect(31, 16, 2, 30); }) },
    office: { bay: 3.0, fl: 4.0, t: tex((g, w, h) => { g.fillStyle = '#5d7385'; g.fillRect(0, 0, w, h); g.fillStyle = '#7d93a4'; g.fillRect(0, 0, w, 20); g.fillStyle = '#e9edf0'; g.fillRect(0, 44, w, 10); g.fillStyle = '#c7d0d6'; g.fillRect(0, 0, 3, h); }) },
    garage: { bay: 6.0, fl: 3.2, t: tex((g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a3d40'; g.fillRect(0, 14, w, 34); g.fillStyle = '#fff'; g.fillRect(0, 14, 5, 34); }) },
    shop: { bay: 6.0, fl: 5.2, t: tex((g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#2b3640'; g.fillRect(4, 18, w - 8, h - 18); g.fillStyle = '#7a8b96'; g.fillRect(4, 18, w - 8, 3); g.fillStyle = '#d8d2c6'; g.fillRect(0, 0, w, 14); g.fillStyle = '#6b2f24'; g.fillRect(6, 14, w - 12, 5); }) },
    plain: { bay: 4.0, fl: 4.0, t: tex((g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#ededed'; g.fillRect(0, h - 4, w, 4); }) }
  };
  const fmat = {}; for (const k in FACADE) fmat[k] = new THREE.MeshLambertMaterial({ map: FACADE[k].t, vertexColors: true, side: THREE.DoubleSide });
  const PAL = { res: [0xb4664c, 0xd8c3a0, 0xe7e2d8, 0x9a948b, 0xc78f63, 0xa65a45, 0xdcd3c3], office: [0xffffff, 0xe3ecf2, 0xd2dce3], garage: [0xd3cfc7, 0xc4c0b8], shop: [0xffffff], plain: [0xe6e2da] };
  const hash = s => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const buf = {}; const B = k => buf[k] = buf[k] || { p: [], uv: [], c: [] };
  const roofsV = [], edges = [];
  const col = new THREE.Color();
  function wall(kind, a, c, z0, z1, tint, v0 = 0) {
    const F = FACADE[kind], L = Math.hypot(c[0] - a[0], c[1] - a[1]), u1 = Math.max(1, Math.round(L / F.bay)), vA = v0, vB = v0 + (z1 - z0) / F.fl, o = B(kind);
    o.p.push(W(a[0], a[1], z0), W(c[0], c[1], z0), W(c[0], c[1], z1), W(a[0], a[1], z0), W(c[0], c[1], z1), W(a[0], a[1], z1));
    o.uv.push(0, vA, u1, vA, u1, vB, 0, vA, u1, vB, 0, vB);
    col.setHex(tint); for (let i = 0; i < 6; i++) o.c.push(col.r, col.g, col.b);
  }
  for (const b of MFD.buildings) {
    const ring = b.ring, z0 = Math.min(...ring.map(p => groundZ(p[0], p[1])));
    const can = !!b.canopy, top = z0 + b.height_ft * FT, bot = can ? top - 1.2 : z0 - 0.5;
    const use = b.use || '', h = hash(b.id);
    const kind = can ? 'plain' : /garage/.test(use) ? 'garage' : /office|hotel/.test(use) ? 'office' : /retail|car wash/.test(use) && b.height_ft <= 30 ? 'shop' : 'res';
    const shops = !can && kind !== 'garage' && kind !== 'shop' && b.height_ft > 30 && (b.status === 'estimate' || /retail|hotel/.test(use));
    const tint = PAL[kind][h % PAL[kind].length], base = shops ? z0 + 5.2 : bot;
    for (const r of [ring, ...(b.holes || [])]) for (let k = 0; k < r.length; k++) { const a = r[k], c = r[(k + 1) % r.length];
      if (shops) wall('shop', a, c, bot, base, 0xffffff, 0);
      wall(kind, a, c, base, top, tint, 0);
      edges.push(W(a[0], a[1], top), W(c[0], c[1], top)); }
    const tri = THREE.ShapeUtils.triangulateShape(ring.map(p => new THREE.Vector2(p[0], p[1])), (b.holes || []).map(hh => hh.map(p => new THREE.Vector2(p[0], p[1]))));
    const all = ring.concat(...(b.holes || []));
    for (const t of tri) for (const i of t) roofsV.push(W(all[i][0], all[i][1], top + 0.05));
    if (can) for (const p of ring) { const g = new THREE.Mesh(new THREE.BoxGeometry(0.5, top - z0, 0.5), mats.garage); g.position.copy(W(p[0] + (ring[2][0] - p[0]) * 0.12, p[1] + (ring[2][1] - p[1]) * 0.12, z0 + (top - z0) / 2)); MFG.add(g); }
  }
  for (const [k, o] of Object.entries(buf)) { const geo = new THREE.BufferGeometry().setFromPoints(o.p); geo.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3)); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, fmat[k]); m.castShadow = true; m.receiveShadow = false; MFG.add(m); pickMeshes.push(m); }
  { const geo = new THREE.BufferGeometry().setFromPoints(roofsV); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xb3b1ad, side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true; MFG.add(m); pickMeshes.push(m); }
  MFG.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(edges), edgeMat));
  const roadPolys = [];
  for (const rd of MFD.roads) { const v = [], hw = rd.width_m / 2, L = rd.line;
    for (let k = 0; k + 1 < L.length; k++) { const [x0, y0] = L[k], [x1, y1] = L[k + 1], d = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / d, uy = (y1 - y0) / d, n = Math.max(1, Math.ceil(d / 6));
      roadPolys.push([[x0 - uy * hw, y0 + ux * hw], [x1 - uy * hw, y1 + ux * hw], [x1 + uy * hw, y1 - ux * hw], [x0 + uy * hw, y0 - ux * hw]]);
      for (let s = 0; s < n; s++) { const a = [x0 + (x1 - x0) * s / n, y0 + (y1 - y0) * s / n], c = [x0 + (x1 - x0) * (s + 1) / n, y0 + (y1 - y0) * (s + 1) / n];
        const q = [[a[0] - uy * hw, a[1] + ux * hw], [c[0] - uy * hw, c[1] + ux * hw], [c[0] + uy * hw, c[1] - ux * hw], [a[0] + uy * hw, a[1] - ux * hw]].map(p => W(p[0], p[1], groundZ(p[0], p[1]) + 0.15));
        v.push(q[0], q[1], q[2], q[0], q[2], q[3]); } }
    const geo = new THREE.BufferGeometry().setFromPoints(v); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, mats.road); m.receiveShadow = true; MFG.add(m); }
  let GRD = null;
  if (MFD.ground) { const G = MFD.ground; GRD = new Uint8Array(G.nx * G.ny); let i = 0; for (let k = 0; k < G.rle.length; k += 2) { GRD.fill(G.rle[k], i, i + G.rle[k + 1]); i += G.rle[k + 1]; }
    const COL = { 1: new THREE.Color(0x6a6d70), 2: new THREE.Color(0xc9c4ba), 3: new THREE.Color(0x8fa36e), 4: new THREE.Color(0x77797b) }, v = [], cc = [], c = G.cell;
    const zc = new Map(); const gz = (x, y) => { const key = x * 100003 + y; let z = zc.get(key); if (z === undefined) { z = groundZ(x, y); zc.set(key, z); } return z; };
    for (let r = 0; r < G.ny; r++) for (let q = 0; q < G.nx; q++) { const cl = GRD[r * G.nx + q]; if (!cl) continue;
      const x = G.x0 + q * c, y = G.y0 + r * c, lift = cl === 2 ? 0.28 : 0.2;
      const P = [[x, y], [x + c, y], [x + c, y + c], [x, y + c]].map(p => W(p[0], p[1], gz(p[0], p[1]) + lift));
      v.push(P[0], P[1], P[2], P[0], P[2], P[3]); for (let k = 0; k < 6; k++) cc.push(COL[cl].r, COL[cl].g, COL[cl].b); }
    const geo = new THREE.BufferGeometry().setFromPoints(v); geo.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.receiveShadow = true; MFG.add(m); }
  if (MFD.trees && MFD.trees.length) { const n = MFD.trees.length, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0x5f7d45 }), n);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.18, 1, 6), new THREE.MeshLambertMaterial({ color: 0x5a4636 }), n);
    MFD.trees.forEach(([x, y], k) => { const z = groundZ(x, y), r = 0.5 + ((k * 7919) % 97) / 97, h = 7 + r * 3;
      q.setFromAxisAngle(up, k * 2.39); m4.compose(W(x, y, z + h * 0.62), q, s.set(2.2 + r, h * 0.36, 2.2 + r)); crown.setMatrixAt(k, m4);
      m4.compose(W(x, y, z + h * 0.25), q, s.set(1, h * 0.5, 1)); trunk.setMatrixAt(k, m4); });
    crown.castShadow = true; MFG.add(crown, trunk); }
  MFG.traverse(o => { if (o.isMesh) o.userData.moorefield = true; });
  const boxes = MFD.buildings.map(b => b.ring).concat(roadPolys).map(r => { const xs = r.map(p => p[0]), ys = r.map(p => p[1]); return { r, x0: Math.min(...xs) - 3, x1: Math.max(...xs) + 3, y0: Math.min(...ys) - 3, y1: Math.max(...ys) + 3 }; });
  const onPaved = (x, y) => { const G = MFD.ground; if (!GRD) return false; const q = Math.floor((x - G.x0) / G.cell), r = Math.floor((y - G.y0) / G.cell);
    if (q < 0 || r < 0 || q >= G.nx || r >= G.ny) return false; const cl = GRD[r * G.nx + q]; return cl === 1 || cl === 2 || cl === 4; };
  window.MF_TREE = { v: 1, test: (x, y) => onPaved(x, y) || boxes.some(b => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && inRingMF(x, y, b.r)) };
  window.MF_LABEL = { text: 'Moorefield Station build-out (estimate)', p: W(820, 2900, groundZ(820, 2900) + 70), school: true };
}
window.setMoorefield = on => { window.MF_ON = !!on && !!MFD; MFG.visible = window.MF_ON; if (window.MF_TREE) window.MF_TREE.v++; setTrees(view !== 'existing'); };
{ const cb = document.getElementById('tMoorefield'), row = cb && cb.closest('label');
  if (cb) { if (!MFD && row) row.hidden = true; cb.checked = !!MFD; cb.onchange = () => window.setMoorefield(cb.checked); } }

const rnd = (k, s) => { const v = Math.sin(k * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
function broadleafGeom() {
  const parts = [], lobes = [[0, 0.55, 0, 0.62], [0.42, 0.45, 0.1, 0.5], [-0.38, 0.5, 0.25, 0.5], [0.05, 0.42, -0.45, 0.5], [-0.2, 0.75, -0.15, 0.42], [0.25, 0.78, 0.3, 0.4], [-0.45, 0.35, -0.25, 0.42]];
  lobes.forEach(([x, y, z, r], i) => {
    const g = new THREE.IcosahedronGeometry(r, 1); const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const vx = p.getX(k), vy = p.getY(k), vz = p.getZ(k), n = 1 + 0.12 * Math.sin(vx * 9 + i) * Math.sin(vy * 11 - i) * Math.sin(vz * 7 + 2 * i); p.setXYZ(k, vx * n + x, vy * n * 0.9 + y, vz * n + z); }
    parts.push(g.toNonIndexed());
  });
  const g = mergeGeometries(parts); g.computeVertexNormals(); g.computeBoundingBox();
  const b = g.boundingBox; g.translate(-(b.max.x + b.min.x) / 2, -b.min.y, -(b.max.z + b.min.z) / 2); g.scale(2 / (b.max.x - b.min.x), 1 / (b.max.y - b.min.y), 2 / (b.max.z - b.min.z));
  return g;
}
function coniferGeom() {
  const g = mergeGeometries([[0.0, 0.55, 1.0], [0.3, 0.5, 0.75], [0.58, 0.42, 0.5]].map(([y0, h, r]) => { const c = new THREE.ConeGeometry(r, h, 8); c.translate(0, y0 + h / 2, 0); return c.toNonIndexed(); }));
  g.computeVertexNormals(); return g;
}
function branchGeom() {
  const parts = [], seg = (a, b, r0, r1) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B);
    const c = new THREE.CylinderGeometry(r1, r0, len, 4); c.translate(0, len / 2, 0);
    c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())); c.translate(A.x, A.y, A.z); parts.push(c.toNonIndexed());
  };
  seg([0, 0, 0], [0, 0.95, 0], 0.05, 0.012);
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2 + 0.4 * Math.sin(i * 3.1), y0 = 0.04 + 0.08 * i, y1 = 0.45 + 0.07 * i, rad = 0.75 + 0.2 * Math.sin(i * 1.7);
    const end = [Math.cos(a) * rad, Math.min(0.92, y1), Math.sin(a) * rad], mid = [end[0] * 0.5, (y0 + end[1]) / 2 + 0.05, end[2] * 0.5];
    seg([0, y0, 0], mid, 0.028, 0.018); seg(mid, end, 0.018, 0.006);
    for (const da of [-0.5, 0.5]) seg(mid, [Math.cos(a + da) * rad * 0.8, Math.min(0.98, end[1] + 0.1), Math.sin(a + da) * rad * 0.8], 0.012, 0.004);
  }
  return mergeGeometries(parts);
}
const G_BROAD = broadleafGeom(), G_CON = coniferGeom(), G_BRANCH = branchGeom();
const G_TRUNK = new THREE.CylinderGeometry(0.7, 1, 1, 6); G_TRUNK.translate(0, 0.5, 0);
const leafOnMat = new THREE.MeshLambertMaterial({ color: 0xffffff }), conMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
const trunkMat = new THREE.MeshLambertMaterial({ color: 0x4e3d2c }), branchMat = new THREE.MeshLambertMaterial({ color: 0x5b4a3c });
const leafOffMat = new THREE.MeshBasicMaterial({ color: 0x6b5646, transparent: true, opacity: 0.08, depthWrite: false });
let leafOff = true;
let growth = 3 * 0.3048;
let nearHide = null;
async function loadTrees(o) {
  o.treesLoading = true;
  const gen = o.gen = (o.gen || 0) + 1;
  const [tb, fb] = await Promise.all(['_t.bin', '_tf.bin'].map(x => fetchBuf(TILES + o.t.id + x)));
  const TRt = new Float32Array(tb), F = new Uint8Array(fb), n = TRt.length / 5;
  if (!o.treesLoading || o.gen !== gen) return;
  let nE = 0; for (let k = 0; k < n; k++) nE += F[k * 2];
  const cB = new THREE.InstancedMesh(G_BROAD, leafOnMat, Math.max(1, n - nE)), cC = new THREE.InstancedMesh(G_CON, conMat, Math.max(1, nE));
  const tk = new THREE.InstancedMesh(G_TRUNK, trunkMat, Math.max(1, n)), br = new THREE.InstancedMesh(G_BRANCH, branchMat, Math.max(1, n - nE));
  cB.castShadow = cC.castShadow = true; cB.receiveShadow = cC.receiveShadow = true;
  const slot = []; { let b = 0, c = 0; for (let k = 0; k < n; k++) slot.push(F[k * 2] ? ['C', c++] : ['B', b++]); }
  const col = new THREE.Color();
  for (let k = 0; k < n; k++) { const kk = k + o.seed, g = 0.8 + 0.35 * rnd(kk, 1), hue = rnd(kk, 2);
    if (slot[k][0] === 'B') { col.setRGB((0.24 + 0.08 * hue) * g, (0.38 + 0.06 * hue) * g, (0.16 + 0.03 * hue) * g); cB.setColorAt(slot[k][1], col); }
    else { col.setRGB(0.13 * g, 0.26 * g, 0.17 * g); cC.setColorAt(slot[k][1], col); } }
  if (n === nE) cB.count = 0; if (nE === 0) cC.count = 0; if (n === 0) tk.count = br.count = 0;
  const roofT = new Uint8Array(n); for (let k = 0; k < n; k++) roofT[k] = (onSchoolRoof(TRt[k * 5], TRt[k * 5 + 1]) || onMarsYard(TRt[k * 5], TRt[k * 5 + 1])) ? 1 : 0;
  o.trees = { TR: TRt, F, n, cB, cC, tk, br, slot, roofT }; o.treesLoading = false;
  setTileTrees(o, typeof view !== 'undefined' && view !== 'existing');
  scene.add(cB, cC, tk, br);
}
function unloadTrees(o) {
  o.treesLoading = false; if (!o.trees) return;
  for (const m of [o.trees.cB, o.trees.cC, o.trees.tk, o.trees.br]) { scene.remove(m); m.dispose(); }
  o.trees = null;
}
function setTileTrees(o, cleared) {
  const T = o.trees; if (!T || !T.n) return;
  if (T.propV !== PROPOSED.v) { T.propT = new Uint8Array(T.n); for (let k = 0; k < T.n; k++) T.propT[k] = onProposed(T.TR[k * 5], T.TR[k * 5 + 1]) ? 1 : 0; T.propV = PROPOSED.v; }
  if (window.MF_TREE && T.mfV !== MF_TREE.v) { T.mfT = new Uint8Array(T.n); for (let k = 0; k < T.n; k++) T.mfT[k] = MF_TREE.test(T.TR[k * 5], T.TR[k * 5 + 1]) ? 1 : 0; T.mfV = MF_TREE.v; }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3();
  T.cB.material = leafOff ? leafOffMat : leafOnMat; T.cB.castShadow = !leafOff; T.br.visible = leafOff;
  for (let k = 0; k < T.n; k++) {
    const kk = k + o.seed, x = T.TR[k * 5], y = T.TR[k * 5 + 1], z = T.TR[k * 5 + 2], h0 = T.TR[k * 5 + 3], h = h0 >= 5 ? h0 + growth : h0, r = T.TR[k * 5 + 4];
    const s = T.roofT[k] || (window.MF_ON && T.mfT && T.mfT[k]) || (cleared && (T.F[k * 2 + 1] || T.propT[k])) || (nearHide && Math.hypot(x - nearHide.x, y - nearHide.y) < Math.max(6, r + 3)) ? 0.0001 : 1, ever = T.slot[k][0] === 'C';
    q.setFromAxisAngle(up, rnd(kk, 3) * Math.PI * 2);
    const base = ever ? 0.12 : 0.3, rr = ever ? Math.min(r, 0.32 * h) : r, j = 0.9 + 0.2 * rnd(kk, 4);
    m.compose(W(x, y, z + h * base), q, sc.set(rr * j * s, h * (1 - base) * s, rr * (2 - j) * s));
    (ever ? T.cC : T.cB).setMatrixAt(T.slot[k][1], m); if (!ever) T.br.setMatrixAt(T.slot[k][1], m);
    const tr = Math.max(0.12, 0.014 * h);
    m.compose(W(x, y, z), q, sc.set(tr * s, (h * base + 1.5) * s, tr * s)); T.tk.setMatrixAt(k, m);
  }
  for (const mm of [T.cB, T.cC, T.tk, T.br]) mm.instanceMatrix.needsUpdate = true;
}
function setTrees(cleared) { for (const o of Object.values(tileObj)) setTileTrees(o, cleared); }
const LOD = MAN.lod;
function lodUpdate() {
  const tx = controls.target.x, ty = -controls.target.z, px = camera.position.x, py = -camera.position.z;
  const list = Object.values(tileObj).map(o => [Math.max(0, Math.min(Math.hypot(o.cx - tx, o.cy - ty), Math.hypot(o.cx - px, o.cy - py)) - 250), o]).sort((a, b) => a[0] - b[0]);
  let changed = false, startHi = 0, startTr = 0;
  for (const [d, o] of list) {
    if (d < LOD.hiIn && !o.hi && !o.hiLoading && startHi < 3) { startHi++; o.hiLoading = true;
      Promise.all([loadTexAsync(o.t.id + '_a.jpg'), o.t.cleared ? loadTexAsync(o.t.id + '_b.jpg') : null])
        .then(([a, b]) => { o.hiLoading = false; o.hi = { a, b }; applyTextures(); }).catch(() => { o.hiLoading = false; }); }
    else if (d > LOD.hiOut && o.hi) { const h = o.hi; o.hi = null; changed = true; applyTextures(); h.a.dispose(); if (h.b) h.b.dispose(); }
    if (d < LOD.trIn && !o.trees && !o.treesLoading && startTr < 3) { startTr++; loadTrees(o).catch(() => { o.treesLoading = false; }); }
    else if (d > LOD.trOut && (o.trees || o.treesLoading)) unloadTrees(o);
  }
  if (changed) applyTextures();
}

const TYPES = {
  vi: { name: 'Monopole suspension (II.B.3.vi)', poles: [[0, 1.0]], susp: true,
    arms: [[0.939, -24.5, 31.5], [0.736, -24.5, 31.5], [0.531, -24.5, 31.5], [1.0, -9, 9]],
    p500: [[18, 0.841], [18, 0.639], [18, 0.434]], p230: [[-17, 0.881], [-17, 0.678], [-17, 0.473]], sh: [[9, 1.0], [-9, 1.0]] },
  vii: { name: 'Monopole double dead-end (II.B.3.vii)', poles: [[0, 1.0]],
    arms: [[0.855, -15, 15], [0.639, -15, 15], [0.426, -15, 15], [1.0, -9.5, 9.5]],
    p500: [[15, 0.855], [15, 0.639], [15, 0.426]], p230: [[-15, 0.855], [-15, 0.639], [-15, 0.426]], sh: [[9.5, 1.0], [-9.5, 1.0]] },
  viii: { name: '2-pole double dead-end (II.B.3.viii)', poles: [[15, 1.0], [-15, 0.845]],
    arms: [[0.938, 2.2, 15], [0.726, 2.2, 15], [0.511, 2.2, 15], [1.0, 6, 15], [0.767, -26, -15], [0.610, -26, -15], [0.459, -26, -15], [0.845, -21, -15]],
    p500: [[2.2, 0.938], [2.2, 0.726], [2.2, 0.511]], p230: [[-26, 0.767], [-26, 0.610], [-26, 0.459]], sh: [[6, 1.0], [-21, 0.845]] },
  ix: { name: 'H-frame suspension (II.B.3.ix)', poles: [[17.5, 1.0], [-17.5, 1.0]], susp: true,
    arms: [[0.859, -48.5, 48.5], [0.517, -36.7, 36.7], [1.0, -23.5, -17.5], [1.0, 17.5, 23.5]],
    p500: [[33.7, 0.722], [0, 0.722], [-33.7, 0.722]], p230: [[26.6, 0.431], [0, 0.431], [-26.6, 0.431]], sh: [[23.5, 1.0], [-23.5, 1.0]] },
  x: { name: 'H-frame double dead-end (II.B.3.x)', poles: [[17, 1.0], [-17, 1.0]],
    arms: [[0.803, -34, 34], [0.504, -30, 30], [1.0, -25, -17], [1.0, 17, 25]],
    p500: [[34, 0.803], [0, 0.803], [-34, 0.803]], p230: [[30, 0.504], [0, 0.504], [-30, 0.504]], sh: [[25, 1.0], [-25, 1.0]] },
  xi: { name: '3-pole double dead-end (II.B.3.xi)', poles: [[33, 1.0], [0, 0.92], [-33, 1.0]],
    arms: [[0.92, 33, 46], [0.92, 0, 13], [0.92, -33, -20], [0.564, 33, 46], [0.564, 0, 13], [0.564, -33, -20]],
    p500: [[37, 0.786], [4, 0.786], [-29, 0.786]], p230: [[37, 0.495], [4, 0.495], [-29, 0.495]], sh: [[33, 1.0], [-33, 1.0]] },
  '500only': { name: '500 kV-only structure, drawn as SC 500 kV 3-pole double dead-end (II.B.3.xii, assumed)', poles: [[40.5, 1.0], [0, 0.80], [-40.5, 1.0]],
    arms: [[0.797, 40.5, 52.5], [0.797, 0, 12], [0.797, -40.5, -28.5]],
    p500: [[48, 0.797], [8, 0.797], [-32.5, 0.797]], p230: [], sh: [[40.5, 1.0], [-40.5, 1.0]] },
  end: { name: 'Substation end structure, drawn as SC 500 kV 3-pole double dead-end (II.B.3.xii, assumed)', poles: [[40.5, 1.0], [0, 0.80], [-40.5, 1.0]],
    arms: [[0.797, 40.5, 52.5], [0.797, 0, 12], [0.797, -40.5, -28.5]],
    p500: [[48, 0.797], [8, 0.797], [-32.5, 0.797]], p230: [], sh: [[40.5, 1.0], [-40.5, 1.0]] },
};
const steel = new THREE.MeshLambertMaterial({ color: 0x8c9196 }), insMat = new THREE.MeshLambertMaterial({ color: 0x9a7d5a });
let highlight = true;
const HI = C3A;
function applyHighlight() {
  steel.color.set(highlight ? HI : 0x8c9196); steel.emissive.set(highlight ? 0x7a2a00 : 0x000000);
  insMat.color.set(highlight ? HI : 0x9a7d5a); insMat.emissive.set(highlight ? 0x7a2a00 : 0x000000);
}
const structGroup = new THREE.Group(), wireGroup = new THREE.Group(); scene.add(structGroup, wireGroup);
function wipe(g) { g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== steel && o.material !== insMat) o.material.dispose(); }); g.clear(); }
const at = (s, off, f, H) => [s.x + s.left[0] * off * FT, s.y + s.left[1] * off * FT, s.z + f * H];
function attach(s, H) { const T = TYPES[s.type]; return { p: [...T.p500, ...T.p230].map(([o, f]) => at(s, o, f, H)), sh: T.sh.map(([o, f]) => at(s, o, f, H)) }; }
function beam(a, b, th) {
  const p0 = W(...a), p1 = W(...b), len = p0.distanceTo(p1); if (len < 0.01) return;
  const m = new THREE.Mesh(new THREE.BoxGeometry(len, th, th), steel);
  m.position.copy(p0.clone().add(p1).multiplyScalar(0.5)); m.lookAt(p1); m.rotateY(Math.PI / 2); m.castShadow = true; structGroup.add(m);
}
function buildStructure(s, H) {
  const T = TYPES[s.type];
  for (const [o, f] of T.poles) {
    const h = f * H, g = new THREE.CylinderGeometry(0.3, 0.75, h, 12); g.translate(0, h / 2, 0);
    const c = at(s, o, 0, H), m = new THREE.Mesh(g, steel); m.position.copy(W(c[0], c[1], s.z)); m.castShadow = true; structGroup.add(m);
  }
  for (const [f, o1, o2] of T.arms) beam(at(s, o1, f, H), at(s, o2, f, H), 0.4);
  for (const [o, f] of [...T.p500, ...T.p230]) {
    const p = W(...at(s, o, f, H)), len = T.susp ? 3.2 : 3.5;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, len, 6), insMat);
    m.position.copy(p).add(new THREE.Vector3(0, T.susp ? len / 2 : -len / 2, 0)); structGroup.add(m);
  }
}
function wire(a, b, sagFrac, color) {
  const span = Math.hypot(b[0] - a[0], b[1] - a[1]), sag = sagFrac * span, n = Math.max(20, Math.ceil(span / 10)), v = []; let low = Infinity;
  for (let s = 0; s <= n; s++) { const u = s / n, x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u, z = a[2] + (b[2] - a[2]) * u - 4 * sag * u * (1 - u);
    v.push(W(x, y, z)); if (s > 0 && s < n) low = Math.min(low, z - groundZ(x, y)); }
  wireGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(v), new THREE.LineBasicMaterial({ color: highlight ? HI : color }))); return low;
}

let view = 'approved';
const hSlider = document.getElementById('hSlider'), sSlider = document.getElementById('sSlider');
let structLabels = [];
const existGroup = new THREE.Group(); scene.add(existGroup);
function buildExisting(sag) {
  wipe(existGroup); if (!document.getElementById('tExist').checked) return;
  const mat = new THREE.MeshLambertMaterial({ color: highlight ? CEX : 0x7d8287 }), wc = highlight ? CEX : 0x3a3a3a;
  for (const l of (S.existing || [])) {
    const T = l.towers;
    for (let k = 0; k < T.length; k++) {
      const t = T[k], a = T[Math.max(0, k - 1)], b = T[Math.min(T.length - 1, k + 1)];
      let dx = b.x - a.x, dy = b.y - a.y; const L = Math.hypot(dx, dy) || 1; t.nx = -dy / L; t.ny = dx / L;
      const g = new THREE.CylinderGeometry(0.25, 0.6, t.h, 8); g.translate(0, t.h / 2, 0);
      const m = new THREE.Mesh(g, mat); m.position.copy(W(t.x, t.y, t.z)); m.castShadow = true; existGroup.add(m);
      for (const f of [0.97, 0.84, 0.71]) { const p0 = W(t.x + t.nx * 4, t.y + t.ny * 4, t.z + f * t.h), p1 = W(t.x - t.nx * 4, t.y - t.ny * 4, t.z + f * t.h);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(p0.distanceTo(p1), 0.3, 0.3), mat); arm.position.copy(p0.clone().add(p1).multiplyScalar(0.5)); arm.lookAt(p1); arm.rotateY(Math.PI / 2); existGroup.add(arm); }
    }
    for (let k = 0; k < T.length - 1; k++) {
      const a = T[k], b = T[k + 1], span = Math.hypot(b.x - a.x, b.y - a.y); if (span > 450) continue;
      for (const side of [4, -4]) for (const f of [0.97, 0.84, 0.71]) {
        const A = [a.x + a.nx * side, a.y + a.ny * side, a.z + f * a.h], B = [b.x + b.nx * side, b.y + b.ny * side, b.z + f * b.h], v = [];
        for (let s = 0; s <= 24; s++) { const u = s / 24; v.push(W(A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u - 4 * sag * span * u * (1 - u))); }
        existGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(v), new THREE.LineBasicMaterial({ color: wc })));
      }
    }
  }
}
const otherGroup = new THREE.Group(); scene.add(otherGroup);
const otherOn = {};
function buildOther(sag) {
  wipe(otherGroup);
  const H = EXTRAS.other_height_ft * FT;
  for (const [k, list] of Object.entries(EXTRAS.other_structures)) {
    if (!otherOn[k]) continue;
    const col = ROUTE_COL[k], mat = new THREE.MeshLambertMaterial({ color: col, emissive: new THREE.Color(col).multiplyScalar(0.35) });
    const lm = new THREE.LineBasicMaterial({ color: col });
    const at2 = (s, off, f) => [s.x + s.left[0] * off * FT, s.y + s.left[1] * off * FT, s.z + f * H];
    for (const s of list) {
      const T = TYPES[s.type];
      const g = new THREE.CylinderGeometry(0.3, 0.75, H, 10); g.translate(0, H / 2, 0);
      const m = new THREE.Mesh(g, mat); m.position.copy(W(s.x, s.y, s.z)); m.castShadow = true; otherGroup.add(m);
      for (const [f, o1, o2] of T.arms) { const p0 = W(...at2(s, o1, f)), p1 = W(...at2(s, o2, f));
        const a = new THREE.Mesh(new THREE.BoxGeometry(p0.distanceTo(p1), 0.4, 0.4), mat); a.position.copy(p0.clone().add(p1).multiplyScalar(0.5)); a.lookAt(p1); a.rotateY(Math.PI / 2); otherGroup.add(a); }
    }
    for (let j = 0; j < list.length - 1; j++) {
      const a = list[j], b = list[j + 1]; if (b.n !== a.n + 1) continue;
      const span = Math.hypot(b.x - a.x, b.y - a.y), TA = TYPES[a.type], TB = TYPES[b.type];
      const PA = [...TA.p500, ...TA.p230], PB = [...TB.p500, ...TB.p230];
      for (let q = 0; q < 6; q++) {
        const A = at2(a, PA[q][0], PA[q][1]), B = at2(b, PB[q][0], PB[q][1]), v = [];
        for (let t = 0; t <= 24; t++) { const u = t / 24; v.push(W(A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u - 4 * sag * span * u * (1 - u))); }
        otherGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(v), lm));
      }
    }
  }
}
function rebuild() {
  wipe(structGroup); wipe(wireGroup);
  growth = +document.getElementById('gSlider').value * FT; document.getElementById('gVal').textContent = document.getElementById('gSlider').value + ' ft';
  document.getElementById('hVal').textContent = hSlider.value + ' ft'; document.getElementById('sVal').textContent = sSlider.value + ' %';
  const show = view !== 'existing';
  applyTextures();
  setTrees(show);
  clearEdge.visible = show && document.getElementById('tClear').checked;
  document.getElementById('viewNote').textContent = MAN.view_notes ? MAN.view_notes[show ? 'approved' : 'existing'] : show ? 'After: Route 3A as approved, structures at every Dominion centerline point, 150 ft clearing. One estimated height for all structures; see Adjust.' : 'Before: today, from LiDAR trees (2022) and County houses; no Route 3A.';
  const tt = document.getElementById('tTable'), ct = document.getElementById('cTable');
  const H = (+hSlider.value) * FT, sag = (+sSlider.value) / 100;
  buildExisting(sag); buildOther(sag);
  if (!show) { tt.innerHTML = '<tr><td class="muted">No new structures in this view.</td></tr>'; ct.innerHTML = ''; structLabels = []; refreshLabels(); return; }
  const A = S.structures.map(s => attach(s, H));
  S.structures.forEach(s => buildStructure(s, H));
  const rows = [];
  for (let k = 0; k < S.structures.length - 1; k++) {
    let l5 = Infinity, l2 = Infinity;
    for (let p = 0; p < 6; p++) { if (!A[k].p[p] || !A[k + 1].p[p]) continue; const low = wire(A[k].p[p], A[k + 1].p[p], sag, p < 3 ? 0x222222 : 0x444444); if (p < 3) l5 = Math.min(l5, low); else l2 = Math.min(l2, low); }
    for (let p = 0; p < 2; p++) wire(A[k].sh[p], A[k + 1].sh[p], sag * 0.8, 0x666666);
    const a = S.structures[k], b = S.structures[k + 1];
    rows.push({ name: a.label + '-' + b.label, span: Math.hypot(b.x - a.x, b.y - a.y), l5, l2 });
  }
  tt.innerHTML = '<tr><th></th><th>Type</th><th>Angle</th><th>ROW</th></tr>' + S.structures.map(s =>
    '<tr><td>' + s.label + (s.kept ? ' *' : '') + '</td><td>' + s.type + (s.midspan ? ' (mid-span)' : '') + '</td><td>' + Math.abs(s.defl).toFixed(0) + '&deg;</td><td>' + s.row_ft + ' ft</td></tr>').join('');
  const f = (low, min) => !isFinite(low) ? '<span class="muted">none</span>' : '<span class="' + (low / FT >= min ? 'ok' : 'bad') + '">' + (low / FT).toFixed(0) + ' ft</span>';
  ct.innerHTML = '<tr><th>Span</th><th>Length</th><th>500 kV</th><th>230 kV</th></tr>' + rows.map(r =>
    '<tr><td>' + r.name + '</td><td>' + (r.span / FT).toFixed(0) + ' ft</td><td>' + f(r.l5, 27.5) + '</td><td>' + f(r.l2, 22.5) + '</td></tr>').join('');
  structLabels = S.structures.map(s => ({ text: s.label, p: W(s.x, s.y, s.z + H + 4) }));
  refreshLabels();
}
const counts = S.structures.reduce((c, s) => (c[s.type] = (c[s.type] || 0) + 1, c), {});
document.getElementById('typeNote').innerHTML = 'Types shown: ' + Object.entries(counts).map(([k, v]) => v + ' ' + TYPES[k].name).join(', ') +
  '. * S3 and S5: kept 2-pole as on the test stretch; the type rules give monopole double dead-end.';

const labelsDiv = document.getElementById('labels');
const fixedLabels = [];
const DEIMOS = MAN.data.deimos ? await fetch(MAN.data.deimos).then(r => r.ok ? r.json() : null).catch(() => null) : null;
const deimosGroup = new THREE.Group(); deimosGroup.visible = view !== 'existing'; scene.add(deimosGroup);
if (DEIMOS) {
  const FTm = 0.3048, wallH = DEIMOS.wall.height_ft * FTm, eqH = DEIMOS.equipment.height_ft * FTm;
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xcdbfa5, side: THREE.DoubleSide }), capMat = new THREE.MeshLambertMaterial({ color: 0xe6ddcc, side: THREE.DoubleSide });
  for (const ring of DEIMOS.wall.outlines || []) {
    const r = ring.slice(0, -1), v = [];
    for (let k = 0; k < r.length; k++) { const a = r[k], c = r[(k + 1) % r.length], za = groundZ(a[0], a[1]), zc = groundZ(c[0], c[1]);
      v.push(W(a[0], a[1], za - 0.5), W(c[0], c[1], zc - 0.5), W(c[0], c[1], zc + wallH), W(a[0], a[1], za - 0.5), W(c[0], c[1], zc + wallH), W(a[0], a[1], za + wallH)); }
    const g = new THREE.BufferGeometry().setFromPoints(v); g.computeVertexNormals();
    const m = new THREE.Mesh(g, wallMat); m.castShadow = m.receiveShadow = true; m.userData.deimos = 'wall'; deimosGroup.add(m); pickMeshes.push(m);
    const tv = []; for (const f of THREE.ShapeUtils.triangulateShape(r.map(q => new THREE.Vector2(q[0], q[1])), [])) for (const i of f) tv.push(W(r[i][0], r[i][1], groundZ(r[i][0], r[i][1]) + wallH));
    const tg = new THREE.BufferGeometry().setFromPoints(tv); tg.computeVertexNormals(); deimosGroup.add(new THREE.Mesh(tg, capMat));
  }
  const envMat = new THREE.MeshLambertMaterial({ color: 0x9aa4ad, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  const steel = new THREE.LineBasicMaterial({ color: 0xc9d1d8 });
  for (const ring of DEIMOS.equipment.groups) {
    const r = ring.slice(0, -1), z0 = Math.min(...r.map(q => groundZ(q[0], q[1]))), top = z0 + eqH, v = [], e = [];
    for (let k = 0; k < r.length; k++) { const a = r[k], c = r[(k + 1) % r.length];
      v.push(W(a[0], a[1], z0), W(c[0], c[1], z0), W(c[0], c[1], top), W(a[0], a[1], z0), W(c[0], c[1], top), W(a[0], a[1], top));
      e.push(W(a[0], a[1], top), W(c[0], c[1], top), W(a[0], a[1], z0), W(a[0], a[1], top)); }
    for (const f of THREE.ShapeUtils.triangulateShape(r.map(q => new THREE.Vector2(q[0], q[1])), [])) for (const i of f) v.push(W(r[i][0], r[i][1], top));
    const g = new THREE.BufferGeometry().setFromPoints(v); g.computeVertexNormals();
    const m = new THREE.Mesh(g, envMat); m.renderOrder = 3; m.userData.deimos = 'equipment'; deimosGroup.add(m); pickMeshes.push(m);
    deimosGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(e), steel));
  }
  const lv = []; for (const s of DEIMOS.layout_lines) lv.push(W(s[0][0], s[0][1], groundZ(s[0][0], s[0][1]) + 0.3), W(s[1][0], s[1][1], groundZ(s[1][0], s[1][1]) + 0.3));
  deimosGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lv), new THREE.LineBasicMaterial({ color: 0xf2f4f6 })));
  if (DEIMOS.label) fixedLabels.push({ text: DEIMOS.label.text, p: W(DEIMOS.label.at[0], DEIMOS.label.at[1], groundZ(DEIMOS.label.at[0], DEIMOS.label.at[1]) + eqH + 8), school: true });
}
document.querySelectorAll('.views button[data-v]').forEach(b => b.addEventListener('click', () => setTimeout(() => { deimosGroup.visible = view !== 'existing'; }, 0)));
if (DEIMOS) { if (DEIMOS.inside) addProposed(DEIMOS.inside); for (const r of DEIMOS.wall.outlines || []) addProposed(r); }
const SHREVE = MAN.data.shreveport ? await fetch(MAN.data.shreveport).then(r => r.ok ? r.json() : null).catch(() => null) : null;
if (SHREVE) {
  const FTm = 0.3048, roofM = new THREE.MeshLambertMaterial({ color: 0x8d9298, side: THREE.DoubleSide });
  for (const b of SHREVE.buildings) {
    const r = b.ring.slice(0, -1), gz = Math.min(...r.map(q => groundZ(q[0], q[1]))), top = gz + b.height_ft * FTm, pos = [], uv = []; let run = 0;
    for (let k = 0; k < r.length; k++) { const a = r[k], c = r[(k + 1) % r.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const P = [[a, gz - 1], [c, gz - 1], [c, top], [a, gz - 1], [c, top], [a, top]], U = [run, run + L, run + L, run, run + L, run];
      for (let i = 0; i < 6; i++) { pos.push(...W(P[i][0][0], P[i][0][1], P[i][1]).toArray()); uv.push(U[i] / 16, Math.max(0, (P[i][1] - gz) / (top - gz))); }
      run += L; }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); wg.computeVertexNormals();
    const wall = new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ map: dcTex[3], side: THREE.DoubleSide, emissive: 0x262626 })); wall.castShadow = wall.receiveShadow = true;
    wall.userData.shreve = b; deimosGroup.add(wall); pickMeshes.push(wall);
    const rv = []; for (const f of THREE.ShapeUtils.triangulateShape(r.map(q => new THREE.Vector2(q[0], q[1])), [])) for (const i of f) rv.push(W(r[i][0], r[i][1], top - 0.6));
    const rg = new THREE.BufferGeometry().setFromPoints(rv); rg.computeVertexNormals(); const roof = new THREE.Mesh(rg, roofM); roof.receiveShadow = true; deimosGroup.add(roof); pickMeshes.push(roof);
  }
  const genM = new THREE.MeshLambertMaterial({ color: 0xe3e6e8 }), genM2 = new THREE.MeshLambertMaterial({ color: 0xcdd2d6 });
  const tier = SHREVE.generators.height_ft * FTm / SHREVE.generators.stacked;
  for (const c of SHREVE.generators.positions) {
    const cx = (c[0][0] + c[2][0]) / 2, cy = (c[0][1] + c[2][1]) / 2, a = Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]), bb = Math.hypot(c[2][0] - c[1][0], c[2][1] - c[1][1]);
    const yaw = Math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0]), z0 = groundZ(cx, cy);
    for (let s = 0; s < SHREVE.generators.stacked; s++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(a, tier - 0.4, bb), s % 2 ? genM2 : genM); m.position.copy(W(cx, cy, z0 + s * tier + tier / 2)); m.rotation.y = yaw; m.castShadow = true; deimosGroup.add(m); }
  }
  if (SHREVE.label) fixedLabels.push({ text: SHREVE.label.text, p: W(SHREVE.label.at[0], SHREVE.label.at[1], groundZ(SHREVE.label.at[0], SHREVE.label.at[1]) + 69 * FTm + 10), school: true });
}
const BCAMP = MAN.data.business_campus ? await fetch(MAN.data.business_campus).then(r => r.ok ? r.json() : null).catch(() => null) : null;
if (BCAMP) {
  const FTm = 0.3048, envMat = new THREE.MeshLambertMaterial({ color: 0x9aa4ad, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  const steel = new THREE.LineBasicMaterial({ color: 0xc9d1d8 }), fenceM = new THREE.LineBasicMaterial({ color: 0xdfe3e6 });
  let topMax = 0;
  for (const y of BCAMP.yards) {
    const fv = [], r = y.ring; for (let k = 0; k < r.length - 1; k++) fv.push(W(r[k][0], r[k][1], groundZ(r[k][0], r[k][1]) + 0.4), W(r[k + 1][0], r[k + 1][1], groundZ(r[k + 1][0], r[k + 1][1]) + 0.4));
    deimosGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(fv), fenceM));
    const h = y.max_height_ft * FTm; topMax = Math.max(topMax, h);
    for (const ring of y.groups) {
      const q = ring.slice(0, -1), z0 = Math.min(...q.map(t => groundZ(t[0], t[1]))), top = z0 + h, v = [], e = [];
      for (let k = 0; k < q.length; k++) { const a = q[k], c = q[(k + 1) % q.length];
        v.push(W(a[0], a[1], z0), W(c[0], c[1], z0), W(c[0], c[1], top), W(a[0], a[1], z0), W(c[0], c[1], top), W(a[0], a[1], top));
        e.push(W(a[0], a[1], top), W(c[0], c[1], top), W(a[0], a[1], z0), W(a[0], a[1], top)); }
      for (const f of THREE.ShapeUtils.triangulateShape(q.map(t => new THREE.Vector2(t[0], t[1])), [])) for (const i of f) v.push(W(q[i][0], q[i][1], top));
      const g = new THREE.BufferGeometry().setFromPoints(v); g.computeVertexNormals();
      const m = new THREE.Mesh(g, envMat); m.renderOrder = 3; deimosGroup.add(m); pickMeshes.push(m);
      deimosGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(e), steel));
    }
  }
  const encM = new THREE.MeshLambertMaterial({ color: 0xcdbfa5 });
  for (const en of BCAMP.enclosures) {
    const c = en.ring, cx = c.reduce((s, t) => s + t[0], 0) / 4, cy = c.reduce((s, t) => s + t[1], 0) / 4, a = Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]), bb = Math.hypot(c[2][0] - c[1][0], c[2][1] - c[1][1]);
    const hh = en.height_ft * FTm, z0 = Math.min(...c.map(t => groundZ(t[0], t[1])));
    const m = new THREE.Mesh(new THREE.BoxGeometry(a, hh + 0.5, bb), encM); m.position.copy(W(cx, cy, z0 + (hh - 0.5) / 2)); m.rotation.y = Math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0]); m.castShadow = m.receiveShadow = true; deimosGroup.add(m); pickMeshes.push(m);
  }
  const lv = []; for (const s of BCAMP.layout_lines) lv.push(W(s[0][0], s[0][1], groundZ(s[0][0], s[0][1]) + 0.3), W(s[1][0], s[1][1], groundZ(s[1][0], s[1][1]) + 0.3));
  deimosGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lv), new THREE.LineBasicMaterial({ color: 0xf2f4f6 })));
  if (BCAMP.label) fixedLabels.push({ text: BCAMP.label.text, p: W(BCAMP.label.at[0], BCAMP.label.at[1], groundZ(BCAMP.label.at[0], BCAMP.label.at[1]) + topMax + 8), school: true });
}
if (SHREVE) { for (const b of SHREVE.buildings) addProposed(b.ring); for (const c of SHREVE.generators.positions) addProposed(c); }
if (BCAMP) for (const y of BCAMP.yards) addProposed(y.ring);
if (PROPOSED.polys.length) { PROPOSED.v++; setTrees(view !== 'existing'); }

{ const br = S.streams.filter(s => s.name === 'BROAD RUN').sort((a, b) => b.p.length - a.p.length)[0];
  if (window.MARS_LABEL) fixedLabels.push(window.MARS_LABEL);
  if (window.MF_LABEL) fixedLabels.push(window.MF_LABEL);
  if (br) { const p = br.p[Math.floor(br.p.length / 2)]; fixedLabels.push({ text: 'Broad Run', p: W(p[0], p[1], groundZ(p[0], p[1]) + 4), water: true }); }
  if (S.aws && !awsPlan.length) fixedLabels.push({ text: 'Amazon Northwoods data center (under construction)', p: W(S.aws.c[0], S.aws.c[1], groundZ(S.aws.c[0], S.aws.c[1]) + S.aws.roof_m + 12), school: true });
  for (const b of awsPlan) { const r = b.ring, cx = r.reduce((a, p) => a + p[0], 0) / r.length, cy = r.reduce((a, p) => a + p[1], 0) / r.length;
    const t = b.name.startsWith('Northwoods') ? 'Northwoods Substation (Dominion, NOVEC)' : 'Amazon ' + b.name + ' - ' + b.height_ft + ' ft' + (b.kind === 'estimate' ? ' (est.)' : '') + (['Building A', 'Building B'].includes(b.name) ? '' : ', planned');
    fixedLabels.push({ text: t, p: W(cx, cy, (b.ffe_m || groundZ(cx, cy)) + b.height_ft * FT + 8), school: true }); }
  for (const s of S.schools) if (tileKey(s.x, s.y)) fixedLabels.push({ text: s.name.replace(/ ES$/, ' Elementary').replace(/ HS$/, ' High School').replace(/ MS$/, ' Middle School'), p: W(s.x, s.y, groundZ(s.x, s.y) + 20), school: true }); }
let labels = [];
function refreshLabels() {
  labelsDiv.innerHTML = '';
  labels = [...structLabels.map(l => ({ ...l, str: true })), ...fixedLabels].map(l => { const d = document.createElement('div'); d.textContent = l.text;
     labelsDiv.appendChild(d); return { ...l, d }; });
}
function labelsDraw() {
  const on = document.getElementById('tLabels').checked;
  for (const l of labels) {
    const dist = camera.position.distanceTo(l.p), v = l.p.clone().project(camera);
    const vis = (l.str ? on && dist < (camera.fov > 50 ? 400 : 1500) : true) && !((l.water || l.school) && camera.fov > 50) && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
    l.d.style.display = vis ? 'block' : 'none';
    if (vis) { l.d.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; l.d.style.top = ((1 - v.y) / 2 * innerHeight) + 'px'; }
  }
}

function cam(pos, target, fov = 45) { const was = nearHide; nearHide = fov > 50 ? { x: pos.x, y: -pos.z } : null; if (was || nearHide) setTrees(view !== 'existing'); camera.fov = fov; camera.updateProjectionMatrix(); controls.touches.ONE = fov > 50 ? THREE.TOUCH.ROTATE : THREE.TOUCH.PAN; camera.position.copy(pos); controls.target.copy(target); controls.update();
  streamHi.traverse(l => { if (l.material) l.material.depthTest = fov > 50; }); }
const R = S.route, segL = R.slice(1).map((p, k) => Math.hypot(p[0] - R[k][0], p[1] - R[k][1])), totL = segL.reduce((a, b) => a + b, 0);
function along(d) { d = Math.max(0, Math.min(totL - 0.01, d)); let k = 0; while (k < segL.length - 1 && d > segL[k]) { d -= segL[k]; k++; }
  const a = R[k], b = R[k + 1], u = d / segL[k]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (b[0] - a[0]) / segL[k], (b[1] - a[1]) / segL[k]]; }
function overview() { const xs = R.map(p => p[0]), ys = R.map(p => p[1]); const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  cam(W(cx + 700, cy - 1500, groundZ(cx, cy) + 1100), W(cx - 150, cy, groundZ(cx, cy))); }
let flying = false, flyD = 0; const flyPos = document.getElementById('flyPos'), flyBtn = document.getElementById('flyBtn');
document.getElementById('camOver').onclick = () => { flying = false; flyBtn.textContent = 'Fly along, Mars to Golden'; overview(); };
const FLY_NOTE = 'Flying along Route 3A from the Mars end toward Golden.';
const FLY_START = (() => { const k = S.structures.findIndex(s => s.label === '#21'); let a = 0; for (let i = 0; i < k; i++) a += segL[i]; return k > 0 ? Math.max(0, a - 120) : 0; })();
const FLY_LOOKS = (() => {
  const pick = S.schools.filter(s => /ROSA LEE CARTER|ROCK RIDGE/.test(s.name)); if (!pick.length) return [];
  const x = pick.reduce((a, s) => a + s.x, 0) / pick.length, y = pick.reduce((a, s) => a + s.y, 0) / pick.length;
  let best = Infinity, at = 0, acc = 0;
  for (let k = 0; k < segL.length; k++) { const p = R[k], q = R[k + 1], dx = q[0] - p[0], dy = q[1] - p[1], L = segL[k];
    const u = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (L * L))), dd = Math.hypot(x - p[0] - u * dx, y - p[1] - u * dy);
    if (dd < best) { best = dd; at = acc + u * L; } acc += L; }
  return [{ x, y, at, note: 'Passing Rosa Lee Carter Elementary School and Rock Ridge High School, to the right of the line.' }];
})();
const FLY_REVEAL = FLY_LOOKS.length ? FLY_LOOKS[0].at - 300 : FLY_START + 300;
function flyView(d) { const ph = d - FLY_REVEAL; return ph < 0 || (ph >= 800 && ph < 950) ? 'existing' : 'approved'; }
const DEG = Math.PI / 180, FLY_PAUSE = FLY_REVEAL + 800, PAN_A = 25 * DEG, PAN_L = 60 * DEG, PAN_R = 55 * DEG, PAUSE_LEN = 7.5;
let pauseT = -1, resumeT = -1, flyPan = 0;
function pausePan(t) { return t < 2.5 ? -PAN_A - (PAN_L - PAN_A) * ease(t / 2.5) : -PAN_L + (PAN_L + PAN_R) * ease((t - 2.5) / 5); }
function panFor(d) {
  if (pauseT >= 0) return pausePan(pauseT);
  if (resumeT >= 0 && d >= FLY_PAUSE) return PAN_R * (1 - ease((d - FLY_PAUSE) / 200));
  if (resumeT < 0 && d < FLY_PAUSE && d > FLY_PAUSE - 200) return -PAN_A * ease((d - (FLY_PAUSE - 200)) / 200);
  return 0; }
function flySpeed(d) {
  if (resumeT >= 0) return 40 * Math.max(0.12, ease(resumeT / 3));
  if (pauseT < 0 && d < FLY_PAUSE && d > FLY_PAUSE - 150) return 40 * Math.max(0.3, ease((FLY_PAUSE - d) / 150));
  return 40; }
const FLY_HOLD = (() => { const k = S.structures.findIndex(s => s.label === 'S4'); let a = 0; for (let i = 0; i < k; i++) a += segL[i]; return k > 0 ? a : Infinity; })();
const holdRad = () => Math.min(20 * Math.PI / 180, 0.6 * Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect));
const ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
function flyTo(d) { const [x, y] = along(d), [xa, ya] = along(d - 150), [xb, yb] = along(d + 150), [x2, y2] = along(d + 320);
  let ux = xb - xa, uy = yb - ya; const L = Math.hypot(ux, uy) || 1; ux /= L; uy /= L;
  let w = 0; for (const lk of FLY_LOOKS) w = Math.max(w, 0.6 * Math.min(ease((d - (lk.at - 600)) / 350), 1 - ease((d - lk.at) / 250)));
  const h = ease((d - FLY_HOLD) / 150);
  const glance = 70 * (1 - Math.cos(2 * Math.PI * (d - FLY_START) / 700)) / 2 * (1 - w / 0.6) * (1 - h) * (1 - ease((d - (FLY_PAUSE - 400)) / 100));
  const lw = ease((d - (FLY_PAUSE + 200)) / 250) * (1 - ease((d - FLY_HOLD) / 250));
  if (resumeT >= 0 && d > FLY_PAUSE + 400) resumeT = -1;
  if (pauseT < 0 && d < FLY_PAUSE - 1) resumeT = -1;
  let tx = x2 - uy * (80 + glance), ty = y2 + ux * (80 + glance), tz = groundZ(x2, y2) + 10, note = FLY_NOTE, side = 10, lift = 85;
  if (h > 0) { const hr = holdRad(), c = Math.cos(hr), sn = Math.sin(hr), hx = x + (ux * c - uy * sn) * 320, hy = y + (uy * c + ux * sn) * 320;
    tx += (hx - tx) * h; ty += (hy - ty) * h; tz += (groundZ(hx, hy) + 10 - tz) * h; }
  for (const lk of FLY_LOOKS) { const wl = 0.6 * Math.min(ease((d - (lk.at - 600)) / 350), 1 - ease((d - lk.at) / 250));
    if (wl > 0) { tx += (lk.x - tx) * wl; ty += (lk.y - ty) * wl; tz += (groundZ(lk.x, lk.y) + 10 - tz) * wl; if (wl > 0.3) note = lk.note;
      side += (-170 - side) * (wl / 0.6); lift += 25 * (wl / 0.6); } }
  if (lw > 0) { const [lx, ly] = along(d + 180);
    side += (15 - side) * lw; lift += (14 - lift) * lw; tx += (lx - tx) * lw; ty += (ly - ty) * lw; tz += (groundZ(lx, ly) + 40 - tz) * lw; }
  flyPan = panFor(d);
  const px = x + uy * side, py = y - ux * side;
  if (flyPan) { const vx = tx - px, vy = ty - py, c = Math.cos(flyPan), sn = Math.sin(flyPan); tx = px + vx * c + vy * sn; ty = py - vx * sn + vy * c; if (pauseT >= 0) note = 'Stopped to look around.'; }
  cam(W(px, py, groundZ(x, y) + lift), W(tx, ty, tz));
  if (flying && document.getElementById('flyAuto').checked) { const v = flyView(d); if (v !== view) document.querySelector('.views button[data-v="' + v + '"]').click(); }
  note = (view === 'existing' ? 'Before (today). ' : 'After (as approved). ') + note;
  const sn = document.getElementById('stepNote'); if (sn.textContent !== note) sn.textContent = note; }
flyBtn.onclick = () => { flying = !flying; flyBtn.textContent = flying ? 'Pause' : 'Fly along, Mars to Golden'; if (flying && (flyD >= totL - 1 || flyD < 1)) flyD = FLY_START; };
flyPos.oninput = () => { flying = false; pauseT = -1; resumeT = -1; flyPan = 0; flyBtn.textContent = 'Fly along, Mars to Golden'; flyD = flyPos.value / 1000 * totL; flyTo(flyD); };
const vpBox = document.getElementById('vpButtons'), vpBtns = [];
{ const VPN = {"22819 back yard": ["Oatlands Grove Pl back yard", "Back yard of a house on Oatlands Grove Pl, on the lawn behind the house"], "23154 Glenorchy Ct": ["Glenorchy Ct", "Beside a house on Glenorchy Ct, the house closest to the line in this stretch"], "43285 Barnstead Dr": ["Barnstead Dr", "Beside a house on Barnstead Dr"]}; for (const v of S.viewpoints) { const n = VPN[v.name]; if (n) { v.name = n[0]; v.desc = n[1]; } } }
for (const v of S.viewpoints) {
  const b = document.createElement('button'); b.textContent = v.name;
  b.onclick = () => { flying = false;
    pin.visible = false;
    const tw = S.structures.find(t => t.label === v.face) || S.structures.reduce((a, t) => Math.hypot(t.x - v.x, t.y - v.y) < Math.hypot(a.x - v.x, a.y - v.y) ? t : a);
    const dx = tw.x - v.x, dy = tw.y - v.y, d = Math.hypot(dx, dy);
    cam(W(v.x, v.y, v.z), W(v.x + dx / d, v.y + dy / d, v.z + Math.tan(12 * Math.PI / 180)), 65);
    const [nst, nd] = nearestStruct(v.x, v.y);
    document.getElementById('vpNote').textContent = v.desc + '. ' + (v.dist_to_centerline_m / FT).toFixed(0) + ' ft to the centerline, ' + (nst === tw ? (d / FT).toFixed(0) + ' ft to ' + tw.label + ' (facing it).' : (nd / FT).toFixed(0) + ' ft to the nearest structure, ' + nst.label + '. Looking along the line toward ' + tw.label + ' (' + (d / FT).toFixed(0) + ' ft).'); };
  vpBox.appendChild(b); vpBtns.push(b);
}
const sel = document.getElementById('goStruct');
sel.innerHTML = '<option value="">choose...</option>' + S.structures.map((s, k) => '<option value="' + k + '">' + s.label + ' - ' + TYPES[s.type].name + '</option>').join('');
let stepIdx = -1;
function showStruct(k) {
  k = Math.max(0, Math.min(S.structures.length - 1, k)); stepIdx = k; const s = S.structures[k]; flying = false; flyBtn.textContent = 'Fly along, Mars to Golden';
  const a = S.structures[Math.max(0, k - 1)], b = S.structures[Math.min(S.structures.length - 1, k + 1)];
  let dx = b.x - a.x, dy = b.y - a.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
  cam(W(s.x - dx * 120 + dy * 140, s.y - dy * 120 - dx * 140, s.z + 70), W(s.x, s.y, s.z + 30));
  sel.value = String(k);
  document.getElementById('stepNote').textContent = s.label + ' (' + (k + 1) + ' of ' + S.structures.length + '): ' + TYPES[s.type].name + ', ' + Math.abs(s.defl).toFixed(0) + ' degree angle' + (s.midspan ? ', mid-span (assumed position)' : '') + '.';
}
sel.onchange = () => { if (sel.value !== '') showStruct(+sel.value); };
document.getElementById('prevStruct').onclick = () => showStruct(stepIdx < 0 ? 0 : stepIdx - 1);
document.getElementById('nextStruct').onclick = () => showStruct(stepIdx + 1);
addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.key === 'ArrowRight') showStruct(stepIdx + 1); if (e.key === 'ArrowLeft') showStruct(stepIdx < 0 ? 0 : stepIdx - 1); });

const mc = document.getElementById('map'), mx = mc.getContext('2d');
const allx = S.tiles.flatMap(t => [t.x0, t.x0 + t.size]), ally = S.tiles.flatMap(t => [t.y0, t.y0 - t.size]);
const MX0 = Math.min(...allx), MX1 = Math.max(...allx), MY0 = Math.min(...ally), MY1 = Math.max(...ally);
const msc = Math.min(mc.width / (MX1 - MX0), mc.height / (MY1 - MY0));
const toM = (x, y) => [(x - MX0) * msc, (MY1 - y) * msc], fromM = (u, v) => [u / msc + MX0, MY1 - v / msc];
const pathM = (pts) => { mx.beginPath(); pts.forEach((p, i) => { const [u, v] = toM(p[0], p[1]); i ? mx.lineTo(u, v) : mx.moveTo(u, v); }); mx.stroke(); };
function drawMap() {
  mx.clearRect(0, 0, mc.width, mc.height);
  mx.fillStyle = 'rgba(120,140,110,.25)'; for (const t of S.tiles) { const [u, v] = toM(t.x0, t.y0); mx.fillRect(u, v, t.size * msc, t.size * msc); }
  mx.strokeStyle = css('--muted'); mx.lineWidth = 1; S.lve.forEach(pathM);
  mx.strokeStyle = COL.water; mx.lineWidth = 2; S.streams.forEach(s => pathM(s.p));
  if (easGroup.visible) for (const e of EASE) { if (!easCatOn(e.cat)) continue; mx.fillStyle = '#' + EAS_COL[e.cat].toString(16).padStart(6, '0') + '88'; for (const r of e.rings) { mx.beginPath(); r.forEach((p, i) => { const [u, v] = toM(p[0], p[1]); i ? mx.lineTo(u, v) : mx.moveTo(u, v); }); mx.fill(); } }
  for (const [k, m] of Object.entries(routeMeshes)) if (m.visible) { mx.strokeStyle = '#' + ROUTE_COL[k].toString(16).padStart(6, '0'); mx.lineWidth = 3; pathM(S.routes[k]); }
  mx.strokeStyle = COL.route3a; mx.lineWidth = 3; pathM(R);
  mx.fillStyle = css('--fg'); for (const s of S.structures) { const [u, v] = toM(s.x, s.y); mx.fillRect(u - 3, v - 3, 6, 6); }
  mx.fillStyle = css('--muted'); mx.font = "600 18px 'Schibsted Grotesk', system-ui";
  S.schools.forEach((s, i) => { const [u, v] = toM(s.x, s.y); mx.beginPath(); mx.arc(u, v, 6, 0, 7); mx.fill(); mx.fillText(s.name, u + 10, v + 5 + i * 20 - (S.schools.length - 1) * 10); });
  mx.fillText('Loudoun Valley Estates (outline)', 10, mc.height - 12);
  const t = controls.target, [cu, cv] = toM(t.x, -t.z), [pu, pv] = toM(camera.position.x, -camera.position.z);
  mx.strokeStyle = css('--fg'); mx.lineWidth = 3; mx.beginPath(); mx.moveTo(pu, pv); mx.lineTo(cu, cv); mx.stroke();
  mx.fillStyle = css('--fg'); mx.beginPath(); mx.arc(pu, pv, 7, 0, 7); mx.fill();
}
mc.onclick = e => { const r = mc.getBoundingClientRect(); const [x, y] = fromM((e.clientX - r.left) * mc.width / r.width, (e.clientY - r.top) * mc.height / r.height);
  flying = false; flyBtn.textContent = 'Fly along, Mars to Golden'; const z = groundZ(x, y); cam(W(x + 250, y - 350, z + 260), W(x, y, z)); };

document.querySelectorAll('.views button[data-v]').forEach(b => b.onclick = () => { view = b.dataset.v; document.querySelectorAll('.views button[data-v]').forEach(x => x.classList.toggle('on', x === b)); rebuild(); });
document.querySelectorAll('.views button[data-s]').forEach(b => b.onclick = () => { leafOff = b.dataset.s === 'off'; document.querySelectorAll('.views button[data-s]').forEach(x => x.classList.toggle('on', x === b)); rebuild(); });
hSlider.oninput = sSlider.oninput = rebuild;
document.getElementById('gSlider').oninput = rebuild;
document.getElementById('tClear').onchange = rebuild;
document.getElementById('tHi').onchange = e => { highlight = e.target.checked; applyHighlight(); rebuild(); };
document.getElementById('tStream').onchange = e => streamHi.visible = e.target.checked;
document.getElementById('tDomRow').onchange = e => domRow.visible = e.target.checked;
document.getElementById('tParcels').onchange = async e => { if (e.target.checked && !parcelLines) await buildParcels(); if (parcelLines) parcelLines.visible = e.target.checked; };
document.getElementById('tExist').onchange = () => rebuild();
function zoom(f) { const off = camera.position.clone().sub(controls.target).multiplyScalar(f); if (off.length() < 3 && f < 1) return; camera.position.copy(controls.target).add(off); controls.update(); }
document.getElementById('zIn').onclick = () => zoom(0.6);
window.goTo = (x, y, dist = 250, h = 120) => { flying = false; const z = groundZ(x, y); cam(W(x + dist * 0.6, y - dist, z + h), W(x, y, z + 15)); };
document.getElementById('zOut').onclick = () => zoom(1.6);
document.getElementById('resetAll').onclick = () => {
  flying = false; flyBtn.textContent = 'Fly along, Mars to Golden'; flyD = 0; flyPos.value = 0;
  view = 'approved'; leafOff = true; highlight = true; applyHighlight();
  document.querySelectorAll('.views button[data-v]').forEach(x => x.classList.toggle('on', x.dataset.v === 'approved'));
  document.querySelectorAll('.views button[data-s]').forEach(x => x.classList.toggle('on', x.dataset.s === 'off'));
  hSlider.value = MAN.sliders.height.default; sSlider.value = MAN.sliders.sag.default; document.getElementById('gSlider').value = MAN.sliders.growth.default;
  const def = { tLabels: true, tStream: true, tClear: true, tDomRow: false, tParcels: false, tExist: true, tHi: true, tEas: false, tRoads: true };
  for (const [id, v] of Object.entries(def)) { const c = document.getElementById(id); if (c) c.checked = v; }
  streamHi.visible = true; domRow.visible = false; easGroup.visible = false; if (parcelLines) parcelLines.visible = false;
  document.querySelectorAll('[data-route]').forEach(c => { c.checked = false; routeMeshes[c.dataset.route].visible = false; });
  document.querySelectorAll('[data-otow]').forEach(c => { c.checked = false; otherOn[c.dataset.otow] = false; });
  document.querySelectorAll('[data-ecat]').forEach(c => { c.checked = true; for (const m of easByCat[c.dataset.ecat]) m.visible = true; });
  pin.visible = false; document.getElementById('addr').value = ''; document.getElementById('goStruct').value = '';
  document.getElementById('vpNote').textContent = 'Drag to move, right-drag to rotate and tilt, scroll or + and - to zoom. Click a spot to see what it is.';
  hideSpot(); setDragMode('move'); history.replaceState(null, '', location.pathname + location.search); rebuild(); startView(); drawMap(); };
document.getElementById('camAws').onclick = () => { if (!S.aws) return; flying = false; flyBtn.textContent = 'Fly along, Mars to Golden';
  const [x, y] = S.aws.c, z = groundZ(x, y); cam(W(x - 520, y - 380, z + 260), W(x, y, z + 10));
  document.getElementById('vpNote').textContent = (awsPlan.length ? 'Amazon Northwoods campus as approved: A and B standing (72 ft, site plan); C and D planned, 3-story, shown at 100 ft (estimate); E 22 ft; substation. ' + EXTRAS.aws_plan.generators + ' generators planned. Click a building for its source.' : 'Amazon Data Services Northwoods, Light Speed Plz (County: under construction). Two buildings traced from the 2026 imagery; height ' + Math.round(S.aws.roof_m / FT) + ' ft is an assumption. ' + S.aws.note); };
document.getElementById('routeToggles').innerHTML = Object.keys(S.routes).map(k => '<div><label style="display:inline"><input type="checkbox" data-route="' + k + '"> <span class="sw" style="background:#' + ROUTE_COL[k].toString(16).padStart(6, '0') + '"></span>' + k + (k === 'Route 3A' ? ' (approved)' : '') + '</label>' + (k === 'Route 3A' ? '<span class="muted">towers in After</span>' : '') +
  (EXTRAS.other_structures[k] ? ' &nbsp;<label style="display:inline"><input type="checkbox" data-otow="' + k + '"> towers (' + EXTRAS.other_structures[k].length + ' here)</label>' : '') + '</div>').join('');
document.querySelectorAll('[data-otow]').forEach(c => c.onchange = () => { otherOn[c.dataset.otow] = c.checked;
  if (c.checked) { routeMeshes[c.dataset.otow].visible = true; document.querySelector('[data-route="' + c.dataset.otow + '"]').checked = true; drawMap(); }
  buildOther((+sSlider.value) / 100); });
document.getElementById('otherNote').innerHTML = '<span class="tag">assumption</span> Tower positions on Routes 1-5 are not in the record. ' + EXTRAS.other_note.replace(/^.*?ASSUMED positions\. /, '') + ' Record totals: ' + Object.entries(EXTRAS.other_record_counts).map(([k, v]) => k.replace('Route ', '') + ': ' + v).join(', ') + ', so the rule places fewer towers than the record, not more.<br>' + (EXTRAS.note_1f || '');
document.querySelectorAll('[data-route]').forEach(c => c.onchange = () => { const k = c.dataset.route; routeMeshes[k].visible = c.checked;
  const t = document.querySelector('[data-otow="' + k + '"]');
  if (t) { t.checked = c.checked; otherOn[k] = c.checked; buildOther((+sSlider.value) / 100); }
  drawMap(); });
const ROWS = MAN.data.row ? (await fetch(MAN.data.row).then(r => r.ok ? r.json() : null).catch(() => null)) : null;
const rowGroups = {};
function offsetLine(pts, d) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let ux = b[0] - a[0], uy = b[1] - a[1]; const L = Math.hypot(ux, uy) || 1; ux /= L; uy /= L;
    out.push([pts[i][0] - uy * d, pts[i][1] + ux * d]);
  }
  return out;
}
function rowFill(pts, half, color) {
  const C = [];
  for (let k = 0; k < pts.length - 1; k++) { const a = pts[k], b = pts[k + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5));
    for (let s = 0; s < n; s++) C.push([a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n]); }
  C.push(pts[pts.length - 1]);
  const NA = 5, cols = [], pos = [], idx = [], ok = [];
  for (let j = 0; j < NA; j++) cols.push(offsetLine(C, half * (1 - 2 * j / (NA - 1))));
  for (let i = 0; i < C.length; i++) for (let j = 0; j < NA; j++) { const [x, y] = cols[j][i]; const t = !!tileKey(x, y); ok.push(t);
    const v = W(x, y, t ? groundZ(x, y) + 0.6 : 0); pos.push(v.x, v.y, v.z); }
  for (let i = 0; i < C.length - 1; i++) for (let j = 0; j < NA - 1; j++) { const a = i * NA + j, b = a + 1, c = a + NA, d = c + 1;
    if (ok[a] && ok[b] && ok[c] && ok[d]) idx.push(a, c, b, b, c, d); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.renderOrder = 2; return m;
}
if (ROWS) for (const [k, runs] of Object.entries(ROWS.routes)) {
  if (!ROUTE_COL[k]) continue;
  const g = new THREE.Group(); g.visible = false; rowGroups[k] = g; scene.add(g);
  for (const r of runs) {
    if (!r.draw || r.pts.length < 2) continue;
    const half = r.width_ft * FT / 2;
    for (const sgn of [1, -1]) { const e = drape(offsetLine(r.pts, sgn * half), ROUTE_COL[k], { dashed: true, dash: [6, 4], lift: 0.8 }); g.add(e); }
    g.add(rowFill(r.pts, half, ROUTE_COL[k]));
  }
}
function syncRow() {
  const on = !document.getElementById('tRowOther') || document.getElementById('tRowOther').checked;
  for (const [k, g] of Object.entries(rowGroups)) { const c = document.querySelector('[data-route="' + k + '"]'); g.visible = on && !!c && c.checked; }
}
document.querySelectorAll('[data-route]').forEach(c => c.addEventListener('change', syncRow));
{ const t = document.getElementById('tRowOther'); if (t) t.addEventListener('change', syncRow); }
syncRow();

document.getElementById('tEas').onchange = e => { easGroup.visible = e.target.checked; drawMap(); };
function easCatOn(c) { const b = document.querySelector('[data-ecat="' + c + '"]'); return !b || b.checked; }
document.querySelectorAll('[data-ecat]').forEach(c => c.onchange = () => { for (const m of easByCat[c.dataset.ecat]) m.visible = c.checked; drawMap(); });
{ const e8 = EASE.find(e => e.cat === 2), os8 = EASE.find(e => e.cat === 5);
  const seven = EASE.filter(e => e.cat === 1), cr = k => seven.filter(e => e.cross_ft[k] > 0).length;
  const lines = [];
  if (e8) lines.push('<b>8th easement offered to the BOS</b> (' + e8.acres + ' ac): Route 3A crosses it for ' + e8.cross_ft['Route 3A'] + ' ft, and ' + e8.row3a_acres + " ac of Dominion's 3A right-of-way lies inside it. Route 3 does not cross it: its centerline passes " + e8.gap_ft['Route 3'] + ' ft outside (a 100 ft right-of-way would not touch it; a 150 ft one would clip ' + e8.r3_overlap_sqft_150 + ' sq ft at the edge). Routes 2 and 4 also pass ' + e8.gap_ft['Route 2'] + ' and ' + e8.gap_ft['Route 4'] + ' ft outside.');
  lines.push('<b>The 7 accepted easements</b> (' + seven.reduce((a, e) => a + e.acres, 0).toFixed(1) + ' ac): ' + ['Route 1', 'Route 1F', 'Route 2', 'Route 3', 'Route 4', 'Route 5', 'Route 3A'].map(k => k + (cr(k) ? ' crosses ' + cr(k) : ' crosses none')).join('; ') + ' (centerlines).');
  if (os8) lines.push('<b>Coalition Parcel 8</b> (County open-space easement, PARID ' + os8.mcpi + ', ' + os8.acres + ' ac): Route 3A crosses it for ' + os8.cross_ft['Route 3A'] + ' ft (' + os8.row3a_acres + ' ac of right-of-way); Route 3 for ' + os8.cross_ft['Route 3'] + ' ft; Route 2 for ' + os8.cross_ft['Route 2'] + ' ft.');
  document.getElementById('easFacts').innerHTML = lines.join('<br>') + '<br>Measured on County parcel and easement layers; route geometry as noted above.';
  document.getElementById('camEas').onclick = () => { if (!e8) return; flying = false; flyBtn.textContent = 'Fly along, Mars to Golden';
    document.getElementById('tEas').checked = true; easGroup.visible = true;
    for (const k of ['Route 3', 'Route 3A']) { routeMeshes[k].visible = true; document.querySelector('[data-route="' + k + '"]').checked = true;
      const t = document.querySelector('[data-otow="' + k + '"]'); if (t) { t.checked = true; otherOn[k] = true; } }
    buildOther((+sSlider.value) / 100);
    const [x, y] = e8.c, z = groundZ(x, y); cam(W(x + 260, y - 420, z + 380), W(x, y, z)); drawMap(); }; }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pin = new THREE.Group();
{ const m = new THREE.MeshBasicMaterial({ color: hx(COL.pin) }), wm = new THREE.MeshBasicMaterial({ color: hx(COL.pin_ring), side: THREE.DoubleSide });
  const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 30, 8), wm); halo.position.y = 15; pin.add(halo);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 30.4, 8), m); stem.position.y = 15.2; pin.add(stem);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 12), m); ball.position.y = 32; pin.add(ball);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 8), wm); cap.position.y = 34.2; pin.add(cap);
  const ring = new THREE.Mesh(new THREE.RingGeometry(8, 11, 40), wm); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.8; pin.add(ring);
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(11, 12.5, 40), new THREE.MeshBasicMaterial({ color: hx(COL.pin), side: THREE.DoubleSide })); ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.8; pin.add(ring2); }
pin.visible = false; scene.add(pin);
function nearestOnRoute(x, y) { let best = null, bd = Infinity;
  for (let k = 0; k < S.route.length - 1; k++) { const a = S.route[k], b = S.route[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)), px = a[0] + dx * u, py = a[1] + dy * u, d = Math.hypot(x - px, y - py);
    if (d < bd) { bd = d; best = [px, py]; } } return best; }
const addrBox = $('addr'), addrRes = $('addrRes'), addrOut = $('addrOut');
function addrMatches(t) { t = t.trim().toLowerCase(); if (!t) return [];
  const a = [], b = []; for (const x of S.addresses) { const s = x[0].toLowerCase(); if (s.startsWith(t)) a.push(x); else if (s.includes(t)) b.push(x); if (a.length >= 8) break; }
  return a.concat(b).slice(0, 8); }
function closeAddrList() { addrRes.hidden = true; addrRes.innerHTML = ''; addrBox.setAttribute('aria-expanded', 'false'); }
function fillAddrList() {
  const t = addrBox.value; if (!t.trim()) { closeAddrList(); addrOut.hidden = true; return; }
  const hit = addrMatches(t);
  if (!hit.length) { closeAddrList(); addrOut.hidden = false;
    addrOut.innerHTML = 'No address in the model area matches "' + esc(t.trim()) + '". Try a house number and street, for example <b>' + esc(MAN.example_address) + '</b>.'; return; }
  addrOut.hidden = true;
  addrRes.innerHTML = hit.map(a => '<button role="option" data-ai="' + S.addresses.indexOf(a) + '">' + esc(a[0]) + '</button>').join('');
  addrRes.hidden = false; addrBox.setAttribute('aria-expanded', 'true');
}
addrBox.addEventListener('input', fillAddrList);
addrBox.addEventListener('focus', () => { addrBox.select(); if (addrBox.value.trim() && !S.addresses.some(x => x[0] === addrBox.value)) fillAddrList(); });
addrBox.addEventListener('keydown', e => {
  if (e.key === 'Enter') { const b = addrRes.querySelector('button'); if (b) b.click(); else fillAddrList(); }
  else if (e.key === 'ArrowDown') { const b = addrRes.querySelector('button'); if (b) { e.preventDefault(); b.focus(); } }
  else if (e.key === 'Escape') closeAddrList();
});
addrRes.addEventListener('click', e => { const b = e.target.closest('[data-ai]'); if (b) showAddr(S.addresses[+b.dataset.ai]); });
addrRes.addEventListener('keydown', e => { const b = e.target.closest('[data-ai]'); if (!b) return;
  if (e.key === 'ArrowDown' && b.nextElementSibling) { e.preventDefault(); b.nextElementSibling.focus(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); (b.previousElementSibling || addrBox).focus(); }
  else if (e.key === 'Escape') { closeAddrList(); addrBox.focus(); } });
$('addrClear').onclick = () => { addrBox.value = ''; closeAddrList(); addrOut.hidden = true; pin.visible = false; addrBox.focus(); };
function showAddr(a) {
  addrBox.value = a[0]; closeAddrList(); addrBox.blur();
  flying = false; flyBtn.textContent = 'Fly along, Mars to Golden';
  const [hx_, hy, hz] = [a[1], a[2], a[3]], [qx, qy] = nearestOnRoute(hx_, hy);
  let ux = qx - hx_, uy = qy - hy; const L = Math.hypot(ux, uy) || 1; ux /= L; uy /= L;
  pin.position.copy(W(hx_, hy, hz)); pin.visible = true;
  cam(W(hx_ - ux * 170 - uy * 60, hy - uy * 170 + ux * 60, hz + 120), W(hx_ + ux * Math.min(L, 120) * 0.6, hy + uy * Math.min(L, 120) * 0.6, hz + 10));
  let nv = -1, nd = Infinity; S.viewpoints.forEach((v, k) => { const d = Math.hypot(v.x - hx_, v.y - hy); if (d < nd) { nd = d; nv = k; } });
  addrOut.hidden = false;
  addrOut.innerHTML = '<div>' + esc(a[0]) + '</div><div class="big">' + Number(a[4]).toLocaleString() + ' ft</div><div class="muted">from the County address point to the Route 3A centerline. Seen from above and behind the house, looking toward the line.</div>' +
    (nv >= 0 ? '<button class="btn" id="addrVp">Nearest street view: ' + esc(S.viewpoints[nv].name) + ' (' + Math.round(nd / FT).toLocaleString() + ' ft away)</button>' : '');
  const vb = $('addrVp'); if (vb) vb.onclick = () => vpBtns[nv].click();
  document.dispatchEvent(new CustomEvent('went'));
}

document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('section[data-pane]').forEach(p => p.hidden = p.dataset.pane !== b.dataset.tab);
  try { localStorage.setItem('gtmTab', b.dataset.tab); } catch (e) {} });
try { const t = localStorage.getItem('gtmTab'); if (t) document.querySelector('.tabs button[data-tab="' + t + '"]')?.click(); } catch (e) {}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

applyHighlight(); rebuild();
document.getElementById('loading').remove();
let last = performance.now(), frame = 0;
let glide = null;
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
renderer.domElement.addEventListener('dblclick', e => {
  const r = renderer.domElement.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(Object.values(tileObj).map(o => o.mesh), false)[0]; if (!hit) return;
  flying = false; flyBtn.textContent = 'Fly along, Mars to Golden';
  clearTimeout(spotT);
  if (nearHide) { nearHide = null; setTrees(view !== 'existing'); camera.fov = 45; camera.updateProjectionMatrix(); controls.touches.ONE = THREE.TOUCH.PAN; }
  const off = camera.position.clone().sub(controls.target); if (off.length() > 500) off.setLength(500);
  if (off.y < 40) off.y = 40;
  glide = { u: 0, t0: controls.target.clone(), t1: hit.point.clone(), p0: camera.position.clone(), p1: hit.point.clone().add(off) };
  document.getElementById('vpNote').textContent = 'Moved to the spot you double-clicked. Drag to look around; double-click again to move on.';
});
const toModel = v => [v.x, -v.z, v.y + Z0];
function inRing(x, y, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
  if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
function distLine(x, y, pts) { let b = Infinity; for (let k = 0; k < pts.length - 1; k++) { const ax = pts[k][0], ay = pts[k][1], dx = pts[k + 1][0] - ax, dy = pts[k + 1][1] - ay, L = dx * dx + dy * dy || 1;
  const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)); b = Math.min(b, Math.hypot(x - ax - u * dx, y - ay - u * dy)); } return b; }
const ftx = m => Math.round(m / FT).toLocaleString() + ' ft';
const nice = s => s.split(' ').map(w => ['ES', 'MS', 'HS'].includes(w) ? w : w.charAt(0) + w.slice(1).toLowerCase()).join(' ');
function nearestStruct(x, y) { let st = null, d = Infinity; for (const s of S.structures) { const q = Math.hypot(s.x - x, s.y - y); if (q < d) { d = q; st = s; } } return [st, d]; }
let spot = null, lastSpot = null;
const spotMark = new THREE.Group(); spotMark.visible = false; scene.add(spotMark);
{ const g = new THREE.CylinderGeometry(0.35, 0.35, 30, 8); g.translate(0, 15, 0); spotMark.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: hx(COL.spot) })));
  const r = new THREE.Mesh(new THREE.RingGeometry(3, 4.5, 32), new THREE.MeshBasicMaterial({ color: hx(COL.spot), side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.y = 0.8; spotMark.add(r); }
function describe(x, y) {
  const lines = []; let title = '';
  const bld = ALLB.find(b => !b.aws && b.r.length > 3 && inRing(x, y, b.r));
  const aws = ALLB.some(b => b.aws && inRing(x, y, b.r));
  let addr = null, ad = Infinity; for (const a of S.addresses) { const d = Math.hypot(a[1] - x, a[2] - y); if (d < ad) { ad = d; addr = a; } }
  let sc = null, sd = Infinity; for (const s of S.schools) { const d = Math.hypot(s.x - x, s.y - y); if (d < sd) { sd = d; sc = s; } }
  const eas = EASE.find(e => e.rings.some(r => inRing(x, y, r)));
  const inLve = (S.lve || []).some(r => inRing(x, y, r));
  const ap = awsPlan.find(b => inRing(x, y, b.ring));
  const mfb = window.MF_ON && window.MFB ? MFB.find(b => inRing(x, y, b.ring)) : null;
  if (mfb) { title = mfb.name; lines.push(mfb.height_ft + ' ft' + (mfb.status === 'built' ? '' : ' (estimate)') + (mfb.stories ? ', ' + mfb.stories + (/garage/.test(mfb.use) ? ' levels' : ' stories') : '') + (mfb.use ? ', ' + mfb.use : '') + (mfb.plan_max_ft ? '; allowed up to ' + mfb.plan_max_ft + ' ft' : '')); lines.push(mfb.basis.charAt(0).toUpperCase() + mfb.basis.slice(1)); lines.push('Source: ' + mfb.source); }
  else if (ap) { title = ap.name.startsWith('Northwoods') ? ap.name : 'Amazon Northwoods ' + ap.name; lines.push(ap.height_ft + ' ft' + (ap.kind === 'estimate' ? ' (estimate)' : ' (from the site plan)') + (ap.stories ? ', ' + ap.stories + '-story' : '') + ', about ' + Math.round(ap.area_sqft / 1000) + ',000 sq ft footprint'); lines.push(ap.basis.charAt(0).toUpperCase() + ap.basis.slice(1)); }
  else if (aws) title = S.aws.name;
  else if (addr && ad < (bld ? 45 : 25)) title = addr[0].replace(', Ashburn', '') + (bld ? '' : ' (near)');
  else if (sc && sd < 200) title = 'Near ' + nice(sc.name);
  else if (eas) title = eas.cat === 2 ? 'The 8th easement (LVE Lot M)' : eas.cat === 3 ? 'Lot L (School Board)' : eas.cat === 5 ? 'Coalition Parcel 8' : 'Conservation easement';
  else title = inLve ? 'Loudoun Valley Estates' : 'Selected spot';
  if (bld) lines.push('Building, roof about ' + ftx(bld.h) + ' above the ground (LiDAR or assumed)');
  if (eas) lines.push(eas.label + ', ' + eas.acres + ' ac');
  lines.push((inLve ? 'Inside' : 'Outside') + ' Loudoun Valley Estates');
  const [st, stD] = nearestStruct(x, y);
  lines.push('Route 3A centerline ' + ftx(distLine(x, y, S.route)) + ' away; nearest structure ' + st.label + ' (' + TYPES[st.type].name.replace(/ \(.*\)/, '').toLowerCase() + ') ' + ftx(stD));
  let ex = Infinity; for (const l of S.existing || []) for (const t of l.towers) ex = Math.min(ex, Math.hypot(t.x - x, t.y - y));
  if (ex < 1500) lines.push('Nearest existing 230 kV tower ' + ftx(ex));
  let br = Infinity; for (const s of S.streams) if (s.name === 'BROAD RUN') br = Math.min(br, distLine(x, y, s.p));
  if (br < 300) lines.push('Broad Run ' + ftx(br) + ' away');
  if (sc && sd < 600 && !title.startsWith('Near')) lines.push(nice(sc.name) + ' ' + ftx(sd) + ' (to the school site point)');
  return { title, lines, src: mfb ? 'moorefield' : ap ? 'amazon' : eas ? 'easements' : bld ? (isSchoolFp(bld) ? 'schools' : 'buildings') : 'positions' };
}
function viewAt(kind, x, y, look) {
  const z = groundZ(x, y), [st] = nearestStruct(x, y);
  if (!look) { const dx = st.x - x, dy = st.y - y, L = Math.hypot(dx, dy); look = L > 1 ? [dx / L, dy / L] : [0, 1]; }
  controls.autoRotate = false; glide = null; flying = false; flyBtn.textContent = 'Fly along, Mars to Golden'; if (spot) spotMark.visible = true;
  if (kind === 'over') cam(W(x - look[0] * 2, y - look[1] * 2, z + 420), W(x, y, z));
  else if (kind === 'bird') cam(W(x - look[0] * 320, y - look[1] * 320, z + 230), W(x + look[0] * 60, y + look[1] * 60, z));
  else if (kind === 'orbit') { cam(W(x - look[0] * 260, y - look[1] * 260, z + 160), W(x, y, z)); controls.autoRotate = true; controls.autoRotateSpeed = 1.2; }
  else if (kind === 'ground') {
    let ex = x, ey = y, moved = false; for (let k = 0; k < 60 && ALLB.some(b => !b.aws && b.r.length > 3 && inRing(ex, ey, b.r)); k++) { ex += look[0]; ey += look[1]; moved = true; }
    if (moved) { ex += look[0] * 3; ey += look[1] * 3; }
    const eye = W(ex, ey, groundZ(ex, ey) + 5.5 * FT), aim = W(st.x, st.y, st.z + 30).sub(eye).normalize();
    spotMark.visible = false;
    cam(eye, eye.clone().add(aim.multiplyScalar(2)), 60);
    return;
  }
}
const spotCard = document.getElementById('spotCard');
function showSpot(x, y) {
  spot = lastSpot = { x, y }; const d = describe(x, y); spot.title = d.title;
  spotMark.position.copy(W(x, y, groundZ(x, y))); spotMark.visible = true;
  document.getElementById('spotTitle').textContent = d.title; document.getElementById('spotSrc').href = 'sources.html#' + d.src;
  document.getElementById('spotLines').innerHTML = d.lines.map(l => '<div>' + l + '</div>').join('');
  document.getElementById('spotMsg').textContent = ''; document.getElementById('spotLines').hidden = false;
  spotCard.hidden = false;
}
function hideSpot() { spotCard.hidden = true; spotMark.visible = false; spot = null; controls.autoRotate = false; }
document.getElementById('spotClose').onclick = hideSpot;

document.querySelectorAll('[data-sv]').forEach(b => b.onclick = () => { if (!spot) return; viewAt(b.dataset.sv, spot.x, spot.y);
  document.getElementById('vpNote').textContent = spot.title + ': ' + b.textContent.toLowerCase() + (b.dataset.sv === 'ground' ? ' (eye 5.5 ft), facing Route 3A; drag to look around.' : '.') + (b.dataset.sv === 'orbit' ? ' Click the view to stop.' : ''); });
function pickPoint(e) {
  const r = renderer.domElement.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects([...Object.values(tileObj).map(o => o.mesh), ...pickMeshes], false)[0]; return hit ? hit.point : null;
}
let downAt = null, spotT = 0;
renderer.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY, performance.now()]; controls.autoRotate = false; glide = null; northSpin = null; });
renderer.domElement.addEventListener('pointerup', e => { if (!downAt || e.button !== 0) return; const [x0, y0, t0] = downAt; downAt = null;
  if (Math.hypot(e.clientX - x0, e.clientY - y0) > 5 || performance.now() - t0 > 500) return;
  const p = pickPoint(e); if (p) { const [x, y] = toModel(p); clearTimeout(spotT); spotT = setTimeout(() => showSpot(x, y), 260); } });

const EDIT = new URLSearchParams(location.search).has('edit') && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname); document.body.classList.toggle('edit', EDIT);
const BM_KEY = 'gtmBookmarks';
const loadMine = () => { try { return JSON.parse(localStorage.getItem(BM_KEY) || '[]'); } catch (e) { return []; } };
const saveMine = a => { try { localStorage.setItem(BM_KEY, JSON.stringify(a)); return true; } catch (e) { return false; } };
const r1 = v => Math.round(v * 10) / 10;
function layersGet() { const o = {}; document.querySelectorAll('[data-pane="layers"] input[type=checkbox]').forEach(c => { const k = c.dataset.route || c.id; if (k) o[k] = c.checked; }); return o; }
function layersApply(o) { if (!o) return; document.querySelectorAll('[data-pane="layers"] input[type=checkbox]').forEach(c => { const k = c.dataset.route || c.id;
  if (k in o && c.checked !== !!o[k]) { c.checked = !!o[k]; c.dispatchEvent(new Event('change', { bubbles: true })); } }); }
const MINI = { play: null, wait: null };
const OPEN = { def: null, on: false, keep: ['Route 3A', 'Route 5'] };
const ORB = { start: null, paused: false };
function currentView(name) { const v = { name, p: toModel(camera.position).map(r1), t: toModel(controls.target).map(r1), fov: camera.fov, v: view, s: leafOff, layers: layersGet() };
  if (controls.autoRotate || ORB.paused) { const sp = controls.autoRotateSpeed; v.orbit = true; if (sp < 0) v.orbitDir = 'right'; if (Math.abs(Math.abs(sp) - 1.2) > 0.01) v.orbitSpeed = Math.round(Math.abs(sp) * 100) / 100;
    if (ORB.start !== null) { const r = Math.hypot(v.p[0] - v.t[0], v.p[1] - v.t[1]), b = ORB.start * Math.PI / 180; v.p = [r1(v.t[0] + r * Math.sin(b)), r1(v.t[1] + r * Math.cos(b)), v.p[2]]; } }
  return v; }
function goMark(b) {
  if (b.stops && b.stops.length >= 2) { if (MINI.play) MINI.play(b); else { MINI.wait = b; goMark({ ...b.stops[0], name: b.name, stops: null }); } return; }
  if ((b.v === 'existing' || b.v === 'approved') && b.v !== view) document.querySelector('.views button[data-v="' + b.v + '"]').click();
  if (b.s !== undefined && b.s !== leafOff) document.querySelector('.views button[data-s="' + (b.s ? 'off' : 'on') + '"]').click();
  if (b.spot) { viewAt(b.kind || 'bird', b.spot[0], b.spot[1], b.look); }
  else { controls.autoRotate = false; glide = null; flying = false; cam(W(...b.p), W(...b.t), b.fov || 45); if (b.orbit) { controls.autoRotate = true; controls.autoRotateSpeed = (b.orbitDir === 'right' ? -1 : 1) * (b.orbitSpeed || 1.2); } }
  if (!OPEN.def && b.layers) { OPEN.def = layersGet(); OPEN.on = true; }
  layersApply(b.layers);
  document.getElementById('vpNote').textContent = b.name + '.';
}
const PGROUPS = ['Community', 'Rock Ridge & Rosa Lee Carter', 'Along the route'];
function grpOf(n) { return /school|\bES\b|\bHS\b/i.test(n) ? 'Rock Ridge & Rosa Lee Carter' : /Broad Run|Amazon/i.test(n) ? 'Along the route' : 'Community'; }
function bmGroups(B) { const G = new Map(PGROUPS.map(g => [g, []])); B.forEach((b, k) => { if (k === 0) return;
    const g = b.group || grpOf(b.name); if (!G.has(g)) G.set(g, []); G.get(g).push([b, k]); });
  const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const out = [...G].map(([g, L]) => '<div class="grp">' + esc(g) + '</div><div class="grid2" data-grp="' + esc(g) + '">' + L.map(([b, k]) =>
    '<button data-bm="b' + k + '" title="' + esc(b.name) + '">' + esc(b.name.split(':')[0]) + '</button>').join('') + '</div>').join('');
  if (window.placeExtras) setTimeout(window.placeExtras, 0); return out; }
function bmRow(b, k, mine) {
  return '<div class="bmrow"><button class="bmgo" data-bm="' + (mine ? 'm' : 'b') + k + '">' + b.name.replace(/</g, '&lt;') + '</button>' +
    (mine ? '<button class="mini bmren" data-ren="' + k + '" title="Rename this bookmark">Rename</button><button class="mini bmdel" data-del="' + k + '" title="Delete this bookmark" aria-label="Delete this bookmark">&times;</button>' : '') + '</div>';
}
function drawMarks() {
  const mine = loadMine();
  document.getElementById('bmMine').innerHTML = mine.length ? mine.map((b, k) => bmRow(b, k, true)).join('') : '<div class="muted">None yet.</div>';
  document.getElementById('bmBuiltin').innerHTML = bmGroups(window.BOOKMARKS || []);
  document.querySelectorAll('[data-bm]').forEach(x => x.onclick = () => { const k = +x.dataset.bm.slice(1); goMark(x.dataset.bm[0] === 'm' ? loadMine()[k] : BOOKMARKS[k]); });
  document.querySelectorAll('[data-ren]').forEach(x => x.onclick = () => { const a = loadMine(), b = a[+x.dataset.ren]; const n = prompt('New name for this bookmark:', b.name); if (n === null || !n.trim()) return; b.name = n.trim(); saveMine(a); drawMarks(); });
  document.querySelectorAll('[data-del]').forEach(x => x.onclick = () => { const a = loadMine(); if (!confirm('Delete the bookmark "' + a[+x.dataset.del].name + '"?')) return; a.splice(+x.dataset.del, 1); saveMine(a); drawMarks(); });
}
function addMark(name) { const a = loadMine(); a.push(currentView(name || ('View ' + (a.length + 1)))); const ok = saveMine(a); drawMarks(); return ok; }
document.getElementById('bmSave').onclick = () => { const n = document.getElementById('bmName'); const ok = addMark(n.value.trim()); n.value = '';
  document.getElementById('bmSaveMsg').textContent = ok ? 'Saved the current view as "' + (loadMine().at(-1) || {}).name + '". It is listed under Your drafts, where you can rename it.' : 'This browser would not save it (private window?). Use "Copy link to this view" instead.'; };
document.getElementById('bmName').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('bmSave').click(); });
document.getElementById('spotSave').onclick = () => { if (!spot) return; const ok = addMark(spot.title); document.getElementById('spotMsg').textContent = ok ? 'Saved to your drafts (Places, Bookmarks).' : 'This browser would not save it.'; };
async function copyText(t, msg) { try { await navigator.clipboard.writeText(t); document.getElementById('bmMsg').textContent = msg; }
  catch (e) { prompt('Copy this:', t); } }
document.getElementById('bmCopyAll').onclick = () => { const a = loadMine(); if (!a.length) { document.getElementById('bmMsg').textContent = 'No drafts to copy yet.'; return; }
  copyText(JSON.stringify(a, null, 1), 'Copied ' + a.length + ' draft' + (a.length > 1 ? 's' : '') + '. Send them to be added to bookmarks.js for everyone.'); };
document.getElementById('bmLink').onclick = () => { const c = currentView(''); const h = '#cam=' + [...c.p, ...c.t, c.fov].join(',') + ';' + view + ';' + (leafOff ? 'off' : 'on');
  history.replaceState(null, '', h); copyText(location.origin + location.pathname + h, 'Link copied. It opens this exact view.'); };
drawMarks();
function startView() {
  const m = /^#cam=([^;]+);(\w+);(\w+)/.exec(location.hash);
  if (m) { const n = m[1].split(',').map(Number); if (n.length === 7 && n.every(isFinite)) { goMark({ name: 'Shared view', p: n.slice(0, 3), t: n.slice(3, 6), fov: n[6], v: m[2], s: m[3] === 'off' }); return; } }
  if (window.BOOKMARKS && BOOKMARKS.length) goMark(BOOKMARKS[0]); else if (MAN.start && MAN.start.spot) viewAt('bird', MAN.start.spot[0], MAN.start.spot[1], MAN.start.look); else overview();
}

let grab = null, dragMode = 'move';
function setDragMode(m) { dragMode = m; document.getElementById('mMove').classList.toggle('on', m === 'move'); document.getElementById('mRot').classList.toggle('on', m === 'rotate');
  renderer.domElement.style.cursor = m === 'move' ? 'grab' : ''; }
document.getElementById('mMove').onclick = () => setDragMode('move');
document.getElementById('mRot').onclick = () => setDragMode('rotate');
const grabPlane = new THREE.Plane(), grabHit = new THREE.Vector3();
function rayFrom(e) { const r = renderer.domElement.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, camera); }
wrap.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'mouse' || e.button !== 0) return;
  const look = !!nearHide || camera.fov > 50;
  const rotate = (dragMode === 'rotate') !== (e.ctrlKey || e.shiftKey || e.metaKey);
  if (look || rotate) { controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE; return; }
  controls.mouseButtons.LEFT = -1;
  rayFrom(e);
  let p = ray.intersectObjects([...Object.values(tileObj).map(o => o.mesh), ...pickMeshes], false)[0]?.point;
  if (!p) { grabPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), controls.target); p = ray.ray.intersectPlane(grabPlane, new THREE.Vector3()); }
  if (!p) return;
  grabPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), p);
  grab = { p: p.clone(), id: e.pointerId }; flying = false; glide = null; controls.autoRotate = false;
  renderer.domElement.style.cursor = 'grabbing';
}, true);
addEventListener('pointermove', e => {
  if (!grab || e.pointerId !== grab.id) return;
  rayFrom(e); if (ray.ray.direction.y > -0.02) return;
  if (!ray.ray.intersectPlane(grabPlane, grabHit)) return;
  const d = grab.p.clone().sub(grabHit); d.y = 0;
  camera.position.add(d); controls.target.add(d);
});
addEventListener('pointerup', e => { if (grab && e.pointerId === grab.id) { grab = null; renderer.domElement.style.cursor = dragMode === 'move' ? 'grab' : ''; } });
setDragMode('move');
const roadDiv = document.getElementById('roadLabels');
const ROADL = (window.ROADS || []).map(r => { const z = groundZ(r[2], r[3]), d = document.createElement('div'); d.className = 'rl c' + r[1]; d.textContent = r[0]; d.style.display = 'none'; roadDiv.appendChild(d);
  return { d, n: r[0], c: r[1], p: W(r[2], r[3], z + 3), q: W(r[2] + r[4] * 10, r[3] + r[5] * 10, z + 3), w: r[0].length * [7.6, 6.9, 6.3][r[1]] + 6, on: false }; });
const RMAX = [6500, 2200, 750];
function roadLabelsDraw() {
  const show = document.getElementById('tRoads').checked, W2 = innerWidth / 2, H2 = innerHeight / 2, boxes = [], cand = [], seen = {};
  const near = camera.fov > 50 ? 0.35 : 1;
  for (const l of ROADL) {
    let vis = false;
    if (show) { const dist = camera.position.distanceTo(l.p);
      if (dist < RMAX[l.c] * near) { const v = l.p.clone().project(camera); if (v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05) { cand.push([l, v, dist]); vis = true; } } }
    if (!vis && l.on) { l.d.style.display = 'none'; l.on = false; }
  }
  cand.sort((a, b) => a[0].c - b[0].c || a[2] - b[2]);
  for (const [l, v] of cand) {
    const x = (v.x + 1) * W2, y = (1 - v.y) * H2, u = l.q.clone().project(camera);
    let ang = Math.atan2(-(u.y - v.y) * H2, (u.x - v.x) * W2); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
    const c = Math.abs(Math.cos(ang)), sn = Math.abs(Math.sin(ang)), bw = l.w * c + 16 * sn, bh = l.w * sn + 16 * c;
    const b = [x - bw / 2, y - bh / 2, x + bw / 2, y + bh / 2];
    const same = (seen[l.n] || []).some(q => Math.hypot(q[0] - x, q[1] - y) < 320);
    if (same || boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) { if (l.on) { l.d.style.display = 'none'; l.on = false; } continue; }
    boxes.push(b); (seen[l.n] = seen[l.n] || []).push([x, y]);
    l.d.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-50%) rotate(' + ang.toFixed(3) + 'rad)';
    if (!l.on) { l.d.style.display = ''; l.on = true; }
  }
}
const compassDial = document.getElementById('compassDial');
let northSpin = null;
function heading() { const f = controls.target.clone().sub(camera.position); return Math.atan2(f.x, -f.z); }
document.getElementById('compass').onclick = () => {
  const h = heading(); if (Math.abs(h) < 0.002) return;
  const off = camera.position.clone().sub(controls.target), Y = new THREE.Vector3(0, 1, 0);
  const test = a => { const o = off.clone().applyAxisAngle(Y, a); return Math.abs(Math.atan2(-o.x, o.z)); };
  const a = test(h) < test(-h) ? h : -h;
  northSpin = { off, a, u: 0, t: controls.target.clone() }; glide = null; controls.autoRotate = false;
};
function compassStep(dt) {
  if (northSpin) { northSpin.u = Math.min(1, northSpin.u + dt / 0.6); const e = northSpin.u * northSpin.u * (3 - 2 * northSpin.u);
    camera.position.copy(northSpin.t).add(northSpin.off.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), northSpin.a * e)); if (northSpin.u >= 1) northSpin = null; }
  compassDial.setAttribute('transform', 'rotate(' + (-heading() * 180 / Math.PI).toFixed(1) + ')');
}
startView();
renderer.setAnimationLoop(now => {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (glide) { glide.u = Math.min(1, glide.u + dt / 0.9); const e = glide.u * glide.u * (3 - 2 * glide.u);
    controls.target.lerpVectors(glide.t0, glide.t1, e); camera.position.lerpVectors(glide.p0, glide.p1, e); if (glide.u >= 1) glide = null; }
  if (flying) { const sp = flySpeed(flyD);
    if (pauseT < 0 && resumeT < 0 && flyD < FLY_PAUSE && flyD + sp * dt >= FLY_PAUSE) { flyD = FLY_PAUSE; pauseT = 0; }
    if (pauseT >= 0) { pauseT += dt; if (pauseT >= PAUSE_LEN) { pauseT = -1; resumeT = 0; flyD += 0.01; } } else { flyD += sp * dt; if (resumeT >= 0) resumeT += dt; } if (flyD >= totL - 1) { flying = false; flyBtn.textContent = 'Fly along, Mars to Golden'; if (view !== 'approved' && document.getElementById('flyAuto').checked) document.querySelector('.views button[data-v="approved"]').click(); } flyTo(flyD); flyPos.value = flyD / totL * 1000; }
  compassStep(dt);
  controls.update();
  const t = controls.target; sun.target.position.copy(t); sun.position.copy(t).add(new THREE.Vector3(-250, 400, 200));
  renderer.render(scene, camera); labelsDraw(); roadLabelsDraw(); if (frame % 6 === 0) drawMap(); frame++;
});
setInterval(lodUpdate, 500);
window.__dbg = { tiles: tileObj, render: () => renderer.render(scene, camera), lodUpdate };
const panel = $('panel'), menuBtn = $('menuBtn'), phone = () => matchMedia('(max-width:900px)').matches;
function setCollapsed(c) { panel.classList.toggle('collapsed', c); menuBtn.textContent = c ? 'Menu' : 'Hide'; menuBtn.setAttribute('aria-expanded', String(!c)); }
menuBtn.onclick = () => setCollapsed(!panel.classList.contains('collapsed'));
setCollapsed(phone());
function frameView() {
  const H = innerHeight, Wd = innerWidth;
  const top = phone() && panel.classList.contains('collapsed') ? Math.round(panel.getBoundingClientRect().bottom) : 0;
  document.documentElement.style.setProperty('--panelB', (top || 130) + 'px');
  if (top > 0 && top < H * 0.5) { camera.aspect = Wd / (H - top); camera.setViewOffset(Wd, H - top, 0, -top, Wd, H); }
  else { camera.aspect = Wd / H; camera.clearViewOffset(); }
  camera.updateProjectionMatrix();
}
addEventListener('resize', frameView); new ResizeObserver(frameView).observe(panel); frameView();
document.addEventListener('went', () => { if (phone()) setCollapsed(true); });
document.querySelector('[data-pane="places"]').addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.id !== 'bmSave' && b.id !== 'bmCopyAll' && b.id !== 'bmLink' && !b.dataset.del && phone()) setCollapsed(true); });
function goHome() { hideSpot(); pin.visible = false; flying = false; { const k = (document.querySelector('#tourPick select') || {}).value; flyBtn.textContent = (!k || k === 'Route 3A') ? 'Fly along, Mars to Golden' : 'Fly along ' + k + ', Mars to Golden'; } history.replaceState(null, '', location.pathname + location.search); startView(); }
$('homeBtn').onclick = goHome; $('homeBtn2').onclick = goHome;
$('resetAll').addEventListener('click', () => { addrOut.hidden = true; closeAddrList(); });
addEventListener('hashchange', () => { if (/^#cam=/.test(location.hash)) startView(); });
{ const t = $('vpNote'); let timer = 0;
  new MutationObserver(() => { if (!t.textContent.trim()) return; t.classList.remove('off'); clearTimeout(timer); timer = setTimeout(() => t.classList.add('off'), 9000); }).observe(t, { childList: true, characterData: true, subtree: true });
  let seen = false; try { seen = localStorage.getItem('gtmHint') === '1'; localStorage.setItem('gtmHint', '1'); } catch (e) {}
  if (FAILED.length) t.textContent = FAILED.length + ' map tile' + (FAILED.length > 1 ? 's' : '') + ' did not load; plain ground is shown there (no LiDAR here). Reload the page to try again.';
  else if (!seen) t.textContent = phone() ? 'One finger moves the map, two fingers turn and zoom. Tap anything to see what it is.' : 'Drag to move, right-drag to turn and tilt, scroll to zoom. Click anything to see what it is; double-click to go there.'; }
function syncAria() {
  document.querySelectorAll('.views button[data-v], .views button[data-s], #mMove, #mRot').forEach(b => b.setAttribute('aria-pressed', String(b.classList.contains('on'))));
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', String(b.classList.contains('on'))));
}
document.addEventListener('click', () => setTimeout(syncAria, 0)); syncAria();
const cv = renderer.domElement; cv.tabIndex = 0; cv.setAttribute('role', 'application'); cv.setAttribute('aria-label', '3D view. Arrow keys move, plus and minus zoom, Q and E turn, bracket keys step along the structures, Enter describes the spot at the center.'); cv.setAttribute('aria-describedby', 'sceneDesc');
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!spotCard.hidden) { const back = spotCard.contains(document.activeElement); hideSpot(); if (back) cv.focus(); } return; }
  if (e.key === 'Enter' && document.activeElement === cv) { const [x, y] = toModel(controls.target); showSpot(x, y); spotCard.querySelector('[data-sv]').focus(); e.preventDefault(); return; }
  if (document.activeElement !== cv) return;
  const f = controls.target.clone().sub(camera.position); f.y = 0; const d = Math.max(10, f.length() * 0.15); f.normalize();
  const r = new THREE.Vector3(-f.z, 0, f.x), mv = v => { camera.position.add(v); controls.target.add(v); };
  if (e.key === 'ArrowUp') { mv(f.multiplyScalar(d)); e.stopImmediatePropagation(); }
  else if (e.key === 'ArrowDown') { mv(f.multiplyScalar(-d)); e.stopImmediatePropagation(); }
  else if (e.key === 'ArrowLeft') { mv(r.multiplyScalar(-d)); e.stopImmediatePropagation(); }
  else if (e.key === 'ArrowRight') { mv(r.multiplyScalar(d)); e.stopImmediatePropagation(); }
  else if (e.key === '+' || e.key === '=') zoom(0.75);
  else if (e.key === '-') zoom(1.33);
  else if (e.key === 'q' || e.key === 'e') { const off = camera.position.clone().sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), e.key === 'q' ? 0.2 : -0.2); camera.position.copy(controls.target).add(off); }
  else if (e.key === ']') showStruct(stepIdx + 1);
  else if (e.key === '[') showStruct(stepIdx < 0 ? 0 : stepIdx - 1);
  else return;
  e.preventDefault();
}, true);
{ const bar = $('viewBar'), txt = $('viewBarText'), spotBtn = $('vbSpot');
  const nearLast = () => lastSpot && Math.hypot(controls.target.x - lastSpot.x, -controls.target.z - lastSpot.y) < 150;
  function syncBar() {
    const cm = toModel(camera.position), low = cm[2] - groundZ(cm[0], cm[1]) < 40;
    const ground = camera.fov > 50 || low, orbit = controls.autoRotate;
    const show = spotCard.hidden && (ground || orbit) && !flying;
    if (bar.hidden !== !show) bar.hidden = !show;
    if (!show) return;
    const t = orbit ? 'Orbiting.' : 'Street-level view.'; if (txt.textContent !== t) txt.textContent = t;
    const s = !!nearLast(); if (spotBtn.hidden !== !s) spotBtn.hidden = !s;
  }
  $('vbOver').onclick = () => {
    const orbit = controls.autoRotate; controls.autoRotate = false; glide = null;
    const c = toModel(camera.position), [x, y] = orbit ? toModel(controls.target) : nearLast() ? [lastSpot.x, lastSpot.y] : c;
    let dx = c[0] - x, dy = c[1] - y; const L = Math.hypot(dx, dy); if (L < 1) { const t = toModel(controls.target); dx = c[0] - t[0]; dy = c[1] - t[1]; const M = Math.hypot(dx, dy) || 1; dx /= M; dy /= M; if (!(Math.hypot(dx, dy) > 0.5)) { dx = 0; dy = -1; } } else { dx /= L; dy /= L; }
    const z = groundZ(x, y); cam(W(x + dx * 700, y + dy * 700, z + 650), W(x - dx * 100, y - dy * 100, z), 45); syncBar();
  };
  spotBtn.onclick = () => { if (lastSpot) { showSpot(lastSpot.x, lastSpot.y); spotCard.querySelector('[data-sv]').focus(); } syncBar(); };
  setInterval(syncBar, 300);
}
if (document.body.classList.contains('edit')) {
  const card = $('spotCard'), title = $('spotTitle'), minB = $('spotMin'), KEY = 'gtmSpotCard';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
  const save = o => { try { localStorage.setItem(KEY, JSON.stringify({ ...load(), ...o })); } catch (e) {} };
  const place = (x, y, w) => { const W0 = innerWidth, H0 = innerHeight; w = Math.min(w || card.offsetWidth, W0 - 16);
    x = Math.max(8, Math.min(W0 - w - 8, x)); y = Math.max(8, Math.min(H0 - 48, y));
    card.classList.add('floated'); card.style.left = x + 'px'; card.style.top = y + 'px'; card.style.width = w + 'px'; };
  const unplace = () => { card.classList.remove('floated'); card.style.left = card.style.top = card.style.width = ''; };
  const setMin = m => { card.classList.toggle('min', m); minB.innerHTML = m ? '&#9633;' : '&minus;'; minB.title = m ? 'Show the whole card' : 'Minimize: show only the title bar';
    minB.setAttribute('aria-expanded', String(!m)); minB.setAttribute('aria-label', m ? 'Show the whole card' : 'Minimize the card'); };
  minB.onclick = () => { const m = !card.classList.contains('min'); setMin(m); save({ min: m }); };
  let drag = null;
  title.addEventListener('pointerdown', e => { if (e.button !== 0) return; const r = card.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width }; title.setPointerCapture(e.pointerId); e.preventDefault(); });
  title.addEventListener('pointermove', e => { if (drag) place(e.clientX - drag.dx, e.clientY - drag.dy, drag.w); });
  title.addEventListener('pointerup', () => { if (!drag) return; drag = null; save({ x: parseFloat(card.style.left), y: parseFloat(card.style.top), w: parseFloat(card.style.width) }); });
  title.addEventListener('dblclick', () => { unplace(); save({ x: null, y: null, w: null }); });
  title.title = 'Drag to move this card; double-click to put it back';
  new MutationObserver(() => { if (card.hidden) return; const o = load(); setMin(!!o.min); if (o.x != null) place(o.x, o.y, o.w); })
    .observe(card, { attributes: true, attributeFilter: ['hidden'] });
}
{ const tiltEl = $('orbTilt'), distEl = $('orbDist'), tiltV = $('orbTiltV'), distV = $('orbDistV');
  const altEl = $('orbAlt'), altV = $('orbAltV');
  const show = () => { const h = Math.sin(tiltEl.value * Math.PI / 180) * distEl.value; altEl.value = Math.round(h / 5) * 5; altV.textContent = (Math.round(h / FT / 5) * 5).toLocaleString('en-US') + ' ft';
    tiltV.textContent = tiltEl.value + ' deg'; distV.textContent = (Math.round(distEl.value / FT / 10) * 10).toLocaleString('en-US') + ' ft'; };
  const reset = () => { tiltEl.value = 32; distEl.value = 310; show(); };
  function orbitSet() {
    if (!spot) return;
    if (!controls.autoRotate && !ORB.paused) viewAt('orbit', spot.x, spot.y);
    const t = controls.target, off = camera.position.clone().sub(t), az = Math.atan2(off.x, off.z);
    const el = tiltEl.value * Math.PI / 180, d = +distEl.value;
    camera.position.set(t.x + Math.sin(az) * Math.cos(el) * d, t.y + Math.sin(el) * d, t.z + Math.cos(az) * Math.cos(el) * d);
    controls.update(); show();
  }
  tiltEl.addEventListener('input', orbitSet); distEl.addEventListener('input', orbitSet);
  altEl.addEventListener('input', () => { const el = tiltEl.value * Math.PI / 180, r = Math.cos(el) * distEl.value, h = +altEl.value;
    const d = Math.hypot(r, h); tiltEl.value = Math.round(Math.atan2(h, r) * 180 / Math.PI); distEl.value = Math.round(d / 10) * 10; orbitSet();
    altV.textContent = (Math.round(h / FT / 5) * 5).toLocaleString('en-US') + ' ft'; });
  const dirShow = () => { const r = controls.autoRotateSpeed < 0; $('orbLeft').classList.toggle('on', !r); $('orbRight').classList.toggle('on', r);
    $('orbLeft').setAttribute('aria-pressed', String(!r)); $('orbRight').setAttribute('aria-pressed', String(r)); };
  const dirSet = right => { if (spot && !controls.autoRotate) orbitSet(); controls.autoRotateSpeed = (right ? -1 : 1) * Math.abs(controls.autoRotateSpeed || 1.2); dirShow(); };
  $('orbLeft').onclick = () => dirSet(false); $('orbRight').onclick = () => dirSet(true);
  const pauseShow = () => { $('orbPause').textContent = ORB.paused ? 'Resume' : 'Pause'; $('orbPause').classList.toggle('on', ORB.paused); $('orbPause').setAttribute('aria-pressed', String(ORB.paused)); };
  $('orbPause').onclick = () => { if (!spot) return; if (ORB.paused) { ORB.paused = false; controls.autoRotate = true; }
    else if (controls.autoRotate) { controls.autoRotate = false; ORB.paused = true; } else { orbitSet(); } pauseShow(); };
  document.querySelector('#spotCard [data-sv="orbit"]').addEventListener('click', dirShow);
  const spEl = $('orbSpeed'), stEl = $('orbStart'), DIRS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  const bearingNow = () => { const t = controls.target, o = camera.position.clone().sub(t); return ((Math.atan2(o.x, -o.z) * 180 / Math.PI) + 360) % 360; };
  const spShow = () => { $('orbSpeedV').textContent = spEl.value + ' s per circle'; $('orbStartV').textContent = DIRS[Math.round(stEl.value / 45) % 8] + ' of the spot (' + stEl.value + ' deg)'; };
  spEl.addEventListener('input', () => { if (spot && !controls.autoRotate) orbitSet(); controls.autoRotateSpeed = (controls.autoRotateSpeed < 0 ? -1 : 1) * 60 / +spEl.value; spShow(); });
  stEl.addEventListener('input', () => { if (spot && !controls.autoRotate) orbitSet(); ORB.start = +stEl.value;
    const t = controls.target, o = camera.position.clone().sub(t), r = Math.hypot(o.x, o.z), b = ORB.start * Math.PI / 180;
    camera.position.set(t.x + r * Math.sin(b), camera.position.y, t.z - r * Math.cos(b)); controls.update(); spShow(); });
  const spReset = () => { spEl.value = 50; ORB.start = null; ORB.paused = false; pauseShow(); stEl.value = Math.round(bearingNow() / 5) * 5 % 360; spShow(); };
  document.querySelector('#spotCard [data-sv="orbit"]').addEventListener('click', () => setTimeout(spReset, 0));
  new MutationObserver(() => { if (!spotCard.hidden) spReset(); }).observe(spotCard, { attributes: true, attributeFilter: ['hidden'] });
  document.querySelector('#spotCard [data-sv="orbit"]').addEventListener('click', reset);
  new MutationObserver(() => { if (!spotCard.hidden) reset(); }).observe(spotCard, { attributes: true, attributeFilter: ['hidden'] });
  reset();
}
if (!/[?&](edit|area)(=|&|$)/.test(location.search) && $('areaRow')) $('areaRow').hidden = true;
{ const sel = $('areaSel'); if (sel) { sel.value = AREA; if (sel.value !== AREA) { const o = document.createElement('option'); o.value = AREA; o.textContent = 'Area: ' + MAN.title; sel.appendChild(o); sel.value = AREA; }
  sel.onchange = () => { const q = new URLSearchParams(location.search); if (sel.value === 'lve') q.delete('area'); else q.set('area', sel.value); const qs = q.toString().replace(/=(&|$)/g, '$1'); location.href = location.pathname + (qs ? '?' + qs : ''); }; } }
$('flyBtn').addEventListener('click', () => { if (phone() && flying) setCollapsed(true); });
document.addEventListener('click', e => { const a = e.target.closest('a[href]'); if (a && /(^|\/)sources\.html/.test(a.getAttribute('href'))) { a.target = '_blank'; a.rel = 'noopener'; } }, true);
$('mapToggle').onclick = () => { const m = $('mapBox').classList.toggle('min'); $('mapToggle').textContent = m ? 'Show map' : 'Hide map'; $('mapToggle').setAttribute('aria-expanded', String(!m)); };
if (!EDIT) document.addEventListener('pointerdown', e => {
  if (!OPEN.on || e.target.closest('canvas')) return;
  if (!e.target.closest('button, input, select, label, a, [role="button"]')) return;
  OPEN.on = false; layersApply(openBase());
}, true);
function openBase() { const o = { ...OPEN.def }; OPEN.keep.forEach(k => { o[k] = true; }); return o; }
document.addEventListener('click', e => { if (!OPEN.def) return;
  const b = e.target.closest('#bmBuiltin button, #bmMine .bmgo, #camOver, #homeBtn2'); if (!b) return;
  OPEN.on = false; layersApply(openBase());
}, true);
vpBtns.forEach(b => { if (/\bHS\b|\bES\b/.test(b.textContent) && !/\(/.test(b.textContent)) b.textContent += ' (ground level)'; });
const PEXTRA = [...vpBtns, $('camEas'), $('camAws')];
window.placeExtras = () => { const box = n => document.querySelector('#bmBuiltin [data-grp="' + n + '"]');
  PEXTRA.forEach(b => { const d = box(b.id === 'camEas' ? 'Community' : grpOf(b.textContent)); if (d) d.appendChild(b); });
  document.querySelectorAll('#bmBuiltin [data-grp]').forEach(d => { const e = !d.children.length; d.hidden = e; d.previousElementSibling.hidden = e; }); };
placeExtras();
{
  const rt = $('routeToggles'); const row = document.createElement('label'); row.className = 'row';
  row.innerHTML = '<input type="checkbox" id="tCallouts" checked>Line labels (name tags on the lines)'; rt.after(row);
  const hud = document.createElement('div'); hud.id = 'hud'; hud.setAttribute('aria-hidden', 'true');
  hud.innerHTML = '<svg id="hudSvg"></svg>'; document.body.appendChild(hud);
  const svg = $('hudSvg'), tags = {}, keep = {};
  const hex = n => '#' + n.toString(16).padStart(6, '0');
  const SAMP = {};
  for (const [k, P] of Object.entries(S.routes)) { const out = [];
    for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 30));
      for (let t = 0; t < n; t++) { const x = a[0] + (b[0] - a[0]) * t / n, y = a[1] + (b[1] - a[1]) * t / n; out.push(W(x, y, groundZ(x, y) + 1)); } }
    SAMP[k] = out; }
  const v = new THREE.Vector3(); let lastKey = '';
  function frame() {
    requestAnimationFrame(frame);
    const on = $('tCallouts') && $('tCallouts').checked;
    const routes = on ? [...document.querySelectorAll('[data-pane="layers"] input[data-route]')].filter(c => c.checked).map(c => c.dataset.route) : [];
    const r = renderer.domElement.getBoundingClientRect(), Wd = r.width, Ht = r.height;
    const key = routes.join() + camera.matrixWorld.elements.map(e => e.toFixed(3)).join() + Wd + 'x' + Ht + '|' + Math.round($('panel').getBoundingClientRect().right) + '|' + $('viewBar').hidden + '|' + ($('mapBox') && $('mapBox').offsetHeight);
    if (key === lastKey) return; lastKey = key;
    const vis = el => el && el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden' ? el.getBoundingClientRect() : null;
    const pr = vis($('panel')), nb = vis($('navBtns')), cp = vis($('caption')), mb = vis($('mapBox')), vb = vis($('viewBar')) || vis($('vbOver') && $('vbOver').parentElement);
    const FL = pr && pr.width < Wd * 0.8 ? pr.right + 8 : r.left + 8, FR = (nb ? nb.left : r.right) - 8;
    const FT = Math.max(r.top + 70, vb ? vb.bottom + 8 : 0), FB = (cp ? cp.top : r.bottom) - 8;
    const inMap = (x, y) => mb && x > mb.left - 8 && y > mb.top - 8;
    const ok = (p, m) => { v.copy(p).project(camera); if (v.z <= -1 || v.z >= 1) return null; const x = (v.x + 1) / 2 * Wd + r.left, y = (1 - v.y) / 2 * Ht + r.top;
      const mx = (FR - FL) * m, my = (FB - FT) * m;
      if (x < FL + mx || x > FR - mx || y < FT + my || y > FB - my || inMap(x, y)) return null;
      if (p.distanceTo(camera.position) > 4000) return null; return [x, y]; };
    const used = [], placed = []; let lines = '';
    Object.keys(tags).forEach(k => { if (!routes.includes(k)) { tags[k].remove(); delete tags[k]; delete keep[k]; } });
    routes.sort((a, b) => (b === 'Route 3A') - (a === 'Route 3A'));
    for (const k of routes) {
      const pts = SAMP[k]; if (!pts) continue; let best = null;
      if (keep[k] != null) { const s = ok(pts[keep[k]], 0.1); if (s && !used.some(u => Math.hypot(u[0] - s[0], u[1] - s[1]) < 90)) best = [keep[k], s]; }
      if (!best) { let bs = Infinity; const cx = (FL + FR) / 2, cy = FT + (FB - FT) * 0.6;
        for (let i = 0; i < pts.length; i += 2) { const s = ok(pts[i], 0.06); if (!s) continue;
          let d = Math.hypot(s[0] - cx, s[1] - cy); if (used.some(u => Math.hypot(u[0] - s[0], u[1] - s[1]) < 120)) d += 2000;
          if (d < bs) { bs = d; best = [i, s]; } } }
      if (!best) { if (tags[k]) tags[k].hidden = true; delete keep[k]; continue; }
      keep[k] = best[0]; const [ax, ay] = best[1]; used.push([ax, ay]);
      let t = tags[k]; if (!t) { t = tags[k] = document.createElement('div'); t.className = 'hudTag'; t.textContent = k === 'Route 3A' ? 'Route 3A (approved)' : k;
        t.style.borderColor = hex(ROUTE_COL[k]); hud.appendChild(t); }
      t.hidden = false; const tw = t.offsetWidth, th = t.offsetHeight;
      const side = ax < (FL + FR) / 2 ? 1 : -1; let bx = ax + side * 40 - (side < 0 ? tw : 0), by = ay - 70 - th;
      const hit = () => placed.some(q => bx < q[0] + q[2] + 6 && bx + tw + 6 > q[0] && by < q[1] + q[3] + 6 && by + th + 6 > q[1]);
      for (let n = 0; n < 12 && hit(); n++) by -= th + 6;
      if (by < FT - 40) { by = ay + 50; for (let n = 0; n < 12 && hit(); n++) by += th + 6; }
      if (hit() || by + th > FB) { t.hidden = true; continue; }
      bx = Math.max(FL, Math.min(FR - tw, bx));
      placed.push([bx, by, tw, th]); t.style.left = bx + 'px'; t.style.top = by + 'px';
      const lx = side > 0 ? bx : bx + tw, ly = by + th / 2 < ay ? by + th : by, c = hex(ROUTE_COL[k]);
      lines += '<line x1="' + lx + '" y1="' + ly + '" x2="' + ax + '" y2="' + ay + '" stroke="#000" stroke-opacity=".65" stroke-width="4"/>' +
        '<line x1="' + lx + '" y1="' + ly + '" x2="' + ax + '" y2="' + ay + '" stroke="' + c + '" stroke-width="2"/>' +
        '<circle cx="' + ax + '" cy="' + ay + '" r="5" fill="' + c + '" stroke="#000" stroke-opacity=".7" stroke-width="2"/>';
    }
    svg.innerHTML = lines;
  }
  requestAnimationFrame(frame);
}
window.__v2 = { MAN, FAILED, setCollapsed, scene, camera, controls, THREE };

{
  const pick = $('tourPick'), MARS = [680, -2518];
  const pieces = k => {
    let P = S.routes[k].slice(); if (Math.hypot(P[0][0] - MARS[0], P[0][1] - MARS[1]) > Math.hypot(P[P.length - 1][0] - MARS[0], P[P.length - 1][1] - MARS[1])) P.reverse();
    const out = []; let cur = [];
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10));
      for (let s = 0; s < n; s++) { const x = a[0] + (b[0] - a[0]) * s / n, y = a[1] + (b[1] - a[1]) * s / n;
        if (tileKey(x, y)) cur.push([x, y]); else if (cur.length) { out.push(cur); cur = []; } }
    }
    if (cur.length) out.push(cur);
    return out.filter(c => c.length >= 30);
  };
  const FAST = 150, SLOW = 40, AB = {};
  for (const a of S.addresses) { const k = Math.floor(a[1] / 200) + ',' + Math.floor(a[2] / 200); (AB[k] = AB[k] || []).push(a); }
  const nearHomes = (x, y) => { let n = 0; const i = Math.floor(x / 200), j = Math.floor(y / 200);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const a of AB[(i + di) + ',' + (j + dj)] || []) if (Math.hypot(a[1] - x, a[2] - y) < 200 && ++n >= 8) return true;
    return false; };
  const speedProfile = ps => { const raw = []; for (const c of ps) for (const q of c) raw.push(nearHomes(q[0], q[1]) ? SLOW : FAST);
    for (let i = 0; i < raw.length;) { if (raw[i] !== SLOW) { i++; continue; } let j = i; while (j < raw.length && raw[j] === SLOW) j++;
      if (j - i < 30) for (let k = i; k < j; k++) raw[k] = FAST; i = j; }
    const W2 = 15; return raw.map((_, i) => { let m = Infinity; for (let k = Math.max(0, i - W2); k <= Math.min(raw.length - 1, i + W2); k++) m = Math.min(m, raw[k]);
      let t = 0, n = 0; for (let k = Math.max(0, i - W2); k <= Math.min(raw.length - 1, i + W2); k++) { t += raw[k]; n++; } return Math.max(m, t / n * 0.5 + m * 0.5); }); };
  const SPEED = {};
  const TOURS = {};
  for (const k of Object.keys(S.routes)) if (k !== 'Route 3A') { const ps = pieces(k); if (ps.length) { TOURS[k] = ps; SPEED[k] = speedProfile(ps); } }
  if (MAN.data.tours) await loadScript(MAN.data.tours).catch(() => {});
  const CUSTOM = (window.TOURS_CUSTOM || []).filter(c => c && c.stops && c.stops.length >= 2);
  const esc = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  pick.innerHTML = '<label for="tourSel" class="muted">Tour</label><select id="tourSel"><option value="Route 3A">Route 3A, as approved</option>' +
    Object.keys(TOURS).map(k => '<option value="' + k + '">' + k + '</option>').join('') +
    CUSTOM.map((c, i) => '<option value="c:' + i + '">' + esc(c.name) + '</option>').join('') + '</select><div id="tourNote" class="muted" style="margin-top:4px"></div>';
  const sel = $('tourSel'), note = $('tourNote'), autoRow = $('flyAuto').closest('label'), posLabel = document.querySelector('label[for="flyPos"]');
  let tour = 'Route 3A', tFlying = false, tD = 0, tPiece = 0, last = 0;
  const lenOf = c => (c.length - 1) * 10, total = () => TOURS[tour].reduce((s, c) => s + lenOf(c), 0);
  const at = (c, d) => { const i = Math.max(0, Math.min(c.length - 1, d / 10)), k = Math.floor(i), f = i - k, a = c[k], b = c[Math.min(c.length - 1, k + 1)]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  function place(dAll) {
    let d = dAll, p = 0; while (p < TOURS[tour].length - 1 && d > lenOf(TOURS[tour][p])) { d -= lenOf(TOURS[tour][p]); p++; }
    const c = TOURS[tour][p], [x, y] = at(c, d), [xa, ya] = at(c, d - 150), [xb, yb] = at(c, d + 150), [x2, y2] = at(c, d + 320);
    let ux = xb - xa, uy = yb - ya; const L = Math.hypot(ux, uy) || 1; ux /= L; uy /= L;
    cam(W(x + uy * 10, y - ux * 10, groundZ(x, y) + 85), W(x2 - uy * 80, y2 + ux * 80, groundZ(x2, y2) + 10));
    const t = 'Flying along ' + tour + ' from the Mars end toward Golden. Tower positions on this route are placed by rule, not from Dominion data.';
    const sn = $('stepNote'); if (sn.textContent !== t) sn.textContent = t;
  }
  function routeOn(k) {
    document.querySelectorAll('[data-pane="layers"] input[data-route]').forEach(c => { const on = c.dataset.route === k || c.dataset.route === 'Route 3A';
      if (c.checked !== on) { c.checked = on; c.dispatchEvent(new Event('change', { bubbles: true })); } });
  }
  function setTour(k) {
    tour = k; tFlying = false; kf.on = false; const three = k === 'Route 3A';
    if (isKF()) { const o = kfObj(); autoRow.hidden = true; flyBtn.textContent = 'Play tour'; posLabel.textContent = 'Position in the tour';
      note.textContent = 'A flight through saved views' + (o && o.stops ? ' (' + o.stops.length + ' stops)' : '') + '.'; kfBuild(o); flyPos.value = 0; return; }
    autoRow.hidden = !three;
    flyBtn.textContent = three ? 'Fly along, Mars to Golden' : 'Fly along ' + k + ', Mars to Golden';
    posLabel.textContent = 'Position along the route, Mars end (left) to Golden end (right)' + (three ? '' : '; only the parts inside the model area');
    note.innerHTML = three ? 'Switches Before and After at the schools and stops behind the homes near #27.' : 'Tower positions on this route are placed by rule, not from Dominion data. <a class="tag" href="sources.html#other-routes" target="_blank" rel="noopener">est.</a>';
    flyPos.value = 0; tD = 0;
  }
  sel.onchange = () => { if (flying) flyBtn.click(); setTour(sel.value); };
  document.addEventListener('click', e => { if (tour === 'Route 3A' && e.target === flyBtn && !flying) routeOn('Route 3A');
    if (tour === 'Route 3A' || e.target !== flyBtn) return; e.stopPropagation();
    if (isKF()) { kfToggle(); return; }
    tFlying = !tFlying; flyBtn.textContent = tFlying ? 'Pause' : 'Fly along ' + tour + ', Mars to Golden';
    if (tFlying) { routeOn(tour); if (tD >= total() - 1) tD = 0; last = 0; requestAnimationFrame(step); if (phone()) setCollapsed(true); } }, true);
  document.addEventListener('input', e => { if (tour === 'Route 3A' || e.target !== flyPos) return; e.stopPropagation();
    if (isKF()) { kf.on = false; flyBtn.textContent = 'Play tour'; kf.t = flyPos.value / 1000 * kf.T; kfPlace(kf.t, true); return; }
    tFlying = false; flyBtn.textContent = 'Fly along ' + tour + ', Mars to Golden'; routeOn(tour); tD = flyPos.value / 1000 * total(); place(tD); }, true);
  function step(now) {
    if (!tFlying || tour === 'Route 3A') return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now; tD += (SPEED[tour][Math.min(SPEED[tour].length - 1, Math.floor(tD / 10))] || SLOW) * dt;
    if (tD >= total() - 1) { tD = total() - 1; tFlying = false; flyBtn.textContent = 'Fly along ' + tour + ', Mars to Golden'; }
    place(tD); flyPos.value = tD / total() * 1000;
    if (tFlying) requestAnimationFrame(step);
  }

  const kf = { o: null, on: false, t: 0, T: 0, ph: [], last: 0, vs: -1 };
  let draftObj = null;
  let miniObj = null;
  const isKF = () => tour === '__draft' || tour === '__mini' || /^c:/.test(tour);
  const kfObj = () => tour === '__draft' ? draftObj : tour === '__mini' ? miniObj : CUSTOM[+tour.slice(2)];
  function kfBuild(o) {
    kf.o = o; kf.ph = []; let t = 0; if (!o || !o.stops.length) { kf.T = 0; return; }
    const st = o.stops;
    for (let i = 0; i < st.length; i++) {
      if (i > 0) { const d = Math.max(0.5, +st[i].sec || 4); kf.ph.push({ type: 'fly', i, t0: t, t1: t + d }); t += d; }
      const h = Math.max(0, +st[i].hold || 0); if (h > 0) { kf.ph.push({ type: 'hold', i, t0: t, t1: t + h }); t += h; }
    }
    kf.T = Math.max(t, 0.01); kf.t = 0; kf.vs = -1;
  }
  function applyVS(stp) {
    if ((stp.v === 'existing' || stp.v === 'approved') && stp.v !== view) document.querySelector('.views button[data-v="' + stp.v + '"]').click();
    if (stp.s !== undefined && stp.s !== leafOff) document.querySelector('.views button[data-s="' + (stp.s ? 'off' : 'on') + '"]').click();
    layersApply(stp.layers);
  }
  const spinP = (q, f) => { const a = (+q.spin || 0) * f * Math.PI / 180; if (!a) return q.p; const dx = q.p[0] - q.t[0], dy = q.p[1] - q.t[1];
    return [q.t[0] + dx * Math.cos(a) - dy * Math.sin(a), q.t[1] + dx * Math.sin(a) + dy * Math.cos(a), q.p[2]]; };
  const cr = (a, b, c, d, u) => a.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u));
  const herm = (u, s0, s1) => (u * u * u - 2 * u * u + u) * s0 + (-2 * u * u * u + 3 * u * u) + (u * u * u - u * u) * s1;
  function kfPlace(t, jump) {
    const st = kf.o.stops, n = st.length; const ph = kf.ph.find(q => t >= q.t0 && t < q.t1) || kf.ph[kf.ph.length - 1];
    let p, tg, fov, at;
    if (!ph || ph.type === 'hold' || t >= kf.T) { const i = ph ? ph.i : 0, f = !ph ? 0 : t >= kf.T ? 1 : (t - ph.t0) / (ph.t1 - ph.t0);
      p = spinP(st[i], ph && ph.type === 'hold' ? f * f * (3 - 2 * f) : (ph && ph.type === 'fly' ? 0 : 1)); tg = st[i].t; fov = st[i].fov || 45; at = i; }
    else {
      const i = ph.i, A = st[Math.max(0, i - 2)], B = st[i - 1], C = st[i], D = st[Math.min(n - 1, i + 1)];
      const s0 = (i - 1 === 0 || (+B.hold || 0) > 0) ? 0 : 1, s1 = (i === n - 1 || (+C.hold || 0) > 0) ? 0 : 1;
      const u = herm((t - ph.t0) / (ph.t1 - ph.t0), s0, s1);
      p = cr(spinP(A, 1), spinP(B, 1), C.p, D.p, u); tg = cr(A.t, B.t, C.t, D.t, u); fov = (B.fov || 45) + ((C.fov || 45) - (B.fov || 45)) * u; at = u < 0.5 ? i - 1 : i;
    }
    if (jump || at !== kf.vs) { applyVS(st[at]); kf.vs = at; }
    controls.autoRotate = false; glide = null; flying = false; cam(W(...p), W(...tg), fov);
    const sn = $('stepNote'), txt = (kf.o.name || 'Tour') + ': stop ' + (at + 1) + ' of ' + n + '.'; if (sn.textContent !== txt) sn.textContent = txt;
  }
  function kfStep(now) {
    if (!kf.on || !isKF()) return;
    const dt = kf.last ? Math.min(0.1, (now - kf.last) / 1000) : 0; kf.last = now; kf.t += dt;
    if (kf.t >= kf.T) { kf.t = kf.T; kf.on = false; flyBtn.textContent = 'Play tour'; if (tour === '__draft') $('tmPlay').textContent = 'Play draft'; }
    kfPlace(kf.t); flyPos.value = kf.t / kf.T * 1000;
    if (kf.on) requestAnimationFrame(kfStep); else if (tour === '__mini') miniDone();
  }
  function kfToggle() {
    if (!kf.o || kf.o.stops.length < 2) return;
    kf.on = !kf.on; flyBtn.textContent = kf.on ? 'Pause' : 'Play tour';
    if (kf.on) { if (kf.t >= kf.T - 0.01) { kf.t = 0; kf.vs = -1; } kf.last = 0; requestAnimationFrame(kfStep); if (phone()) setCollapsed(true); }
  }

  function miniDone() { const k = sel.value; tour = k; kf.on = false; setTour(k); }
  MINI.play = b => { kf.on = false; tFlying = false; if (flying) flyBtn.click(); miniObj = { name: b.name, stops: b.stops }; tour = '__mini'; kfBuild(miniObj); kf.on = false; kfToggle(); };
  renderer.domElement.addEventListener('pointerdown', () => { if (kf.on) { kf.on = false; if (tour === '__mini') miniDone(); else { flyBtn.textContent = 'Play tour'; if (tour === '__draft') $('tmPlay').textContent = 'Play draft'; } } });

  if (EDIT) {
    const TM_KEY = 'gtmTourDraft', msg = t => { $('tmMsg').textContent = t; };
    const loadD = () => { try { const d = JSON.parse(localStorage.getItem(TM_KEY) || 'null'); if (d && Array.isArray(d.stops)) return d; } catch (e) {} return { name: '', stops: [] }; };
    const saveD = d => { try { localStorage.setItem(TM_KEY, JSON.stringify(d)); return true; } catch (e) { return false; } };
    let D = loadD(); $('tmName').value = D.name || '';
    const dist = (a, b) => Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]);
    const snap = () => { const c = currentView(''); return { p: c.p, t: c.t, fov: c.fov, v: c.v, s: c.s, layers: c.layers }; };
    function draw() {
      $('tmList').innerHTML = D.stops.length ? D.stops.map((q, i) => '<div class="bmrow" style="flex-wrap:wrap;gap:4px;align-items:center">' +
        '<button class="bmgo" data-tg="' + i + '" title="Go to this stop">Stop ' + (i + 1) + (q.v === 'existing' ? ', Before' : ', After') + '</button>' +
        '<button class="mini" data-tu="' + i + '" title="Replace this stop with the current view">Use this view</button>' +
        '<button class="mini" data-tm="' + i + ',-1" title="Move earlier" aria-label="Move stop ' + (i + 1) + ' earlier"' + (i ? '' : ' disabled') + '>&uarr;</button>' +
        '<button class="mini" data-tm="' + i + ',1" title="Move later" aria-label="Move stop ' + (i + 1) + ' later"' + (i < D.stops.length - 1 ? '' : ' disabled') + '>&darr;</button>' +
        '<button class="mini bmdel" data-td="' + i + '" title="Delete this stop" aria-label="Delete stop ' + (i + 1) + '">&times;</button>' +
        '<div class="muted" style="width:100%;display:flex;gap:6px;align-items:center">' +
        (i ? '<label>Fly here in <input class="field" style="width:4.5em;display:inline-block" type="number" min="0.5" max="120" step="0.5" data-ts="' + i + '" value="' + q.sec + '"> s</label>' : '<span>Start</span>') +
        '<label>pause <input class="field" style="width:4.5em;display:inline-block" type="number" min="0" max="60" step="0.5" data-th="' + i + '" value="' + (q.hold || 0) + '"> s</label>' +
        '<label title="Circle the spot during the pause">circle <input class="field" style="width:4.5em;display:inline-block" type="number" min="0" max="360" step="15" data-tsp="' + i + '" value="' + Math.abs(q.spin || 0) + '"> deg</label>' +
        '<select class="field" style="width:auto;display:inline-block" data-tdir="' + i + '" aria-label="Circle direction for stop ' + (i + 1) + '"><option value="-1"' + ((q.spin || 0) <= 0 ? ' selected' : '') + '>left</option><option value="1"' + ((q.spin || 0) > 0 ? ' selected' : '') + '>right</option></select></div></div>').join('')
        : '<div class="muted">No stops yet.</div>';
      document.querySelectorAll('[data-tg]').forEach(b => b.onclick = () => { const q = D.stops[+b.dataset.tg]; goMark({ name: 'Stop ' + (+b.dataset.tg + 1), ...q }); });
      document.querySelectorAll('[data-tu]').forEach(b => b.onclick = () => { const i = +b.dataset.tu; D.stops[i] = { ...D.stops[i], ...snap() }; saveD(D); draw(); msg('Stop ' + (i + 1) + ' now uses the current view.'); });
      document.querySelectorAll('[data-tm]').forEach(b => b.onclick = () => { const [i, d] = b.dataset.tm.split(',').map(Number), j = i + d; if (j < 0 || j >= D.stops.length) return;
        [D.stops[i], D.stops[j]] = [D.stops[j], D.stops[i]]; saveD(D); draw(); });
      document.querySelectorAll('[data-td]').forEach(b => b.onclick = () => { const i = +b.dataset.td; if (!confirm('Delete stop ' + (i + 1) + '?')) return; D.stops.splice(i, 1); saveD(D); draw(); });
      document.querySelectorAll('[data-ts]').forEach(x => x.onchange = () => { D.stops[+x.dataset.ts].sec = Math.max(0.5, +x.value || 4); saveD(D); draw(); });
      const spinOf = i => Math.max(0, Math.min(360, +document.querySelector('[data-tsp="' + i + '"]').value || 0)) * +document.querySelector('[data-tdir="' + i + '"]').value;
      document.querySelectorAll('[data-tdir]').forEach(x => x.onchange = () => { D.stops[+x.dataset.tdir].spin = spinOf(+x.dataset.tdir); saveD(D); draw(); });
      document.querySelectorAll('[data-tsp]').forEach(x => x.onchange = () => { const q = D.stops[+x.dataset.tsp]; q.spin = spinOf(+x.dataset.tsp);
        if (q.spin) q.hold = Math.max(+q.hold || 0, Math.max(2, Math.round(Math.abs(q.spin) / 30)));
        saveD(D); draw(); });
      document.querySelectorAll('[data-th]').forEach(x => x.onchange = () => { D.stops[+x.dataset.th].hold = Math.max(0, +x.value || 0); saveD(D); draw(); });
      const T = D.stops.reduce((s, q, i) => s + (i ? +q.sec || 0 : 0) + (+q.hold || 0), 0);
      if (D.stops.length) msg(D.stops.length + ' stops, about ' + Math.round(T) + ' seconds.');
    }
    const D2R = Math.PI / 180, dist01 = v => 20 * Math.pow(150, v / 1000), dist10 = d => Math.round(1000 * Math.log(Math.max(20, Math.min(3000, d)) / 20) / Math.log(150));
    const camGet = () => { const P = toModel(camera.position), T = toModel(controls.target), v = [P[0] - T[0], P[1] - T[1], P[2] - T[2]], d = Math.hypot(...v) || 1;
      return { P, T, d, head: Math.atan2(v[1], v[0]) / D2R, dive: Math.asin(Math.max(-1, Math.min(1, v[2] / d))) / D2R }; };
    const camPut = (P, T) => { const g = groundZ(P[0], P[1]); if (P[2] < g + 2) P[2] = g + 2; controls.autoRotate = false; glide = null; flying = false; cam(W(...P), W(...T), camera.fov); };
    const fromAngles = (T, head, dive, d) => [T[0] + d * Math.cos(dive * D2R) * Math.cos(head * D2R), T[1] + d * Math.cos(dive * D2R) * Math.sin(head * D2R), T[2] + d * Math.sin(dive * D2R)];
    let aiming = 0;
    const camShow = () => { if (Date.now() - aiming < 400) return; const c = camGet();
      $('tcTurn').value = Math.round(c.head); $('tcDive').value = Math.round(Math.max(2, Math.min(89, c.dive))); $('tcDist').value = dist10(c.d); camLabels();
      const h = altNow(); if (isFinite(h)) { $('tcAlt').value = alt10(h); $('tcAltV').textContent = Math.round(h / FT / 5) * 5 + ' ft'; } };
    const camLabels = () => { $('tcTurnV').textContent = $('tcTurn').value + ' deg'; $('tcDiveV').textContent = $('tcDive').value + ' deg';
      $('tcDistV').textContent = Math.round(dist01(+$('tcDist').value) / FT / 10) * 10 + ' ft'; };
    const camSlide = () => { aiming = Date.now(); const c = camGet(); camPut(fromAngles(c.T, +$('tcTurn').value, +$('tcDive').value, dist01(+$('tcDist').value)), c.T); camLabels(); };
    ['tcTurn', 'tcDive', 'tcDist'].forEach(id => $(id).addEventListener('input', camSlide));
    const alt01 = v => 3 * Math.pow(500, v / 1000), alt10 = h => Math.round(1000 * Math.log(Math.max(3, Math.min(1500, h)) / 3) / Math.log(500));
    const altNow = () => { const P = toModel(camera.position); return P[2] - groundZ(P[0], P[1]); };
    $('tcAlt').addEventListener('input', () => { aiming = Date.now(); const c = camGet(), h = alt01(+$('tcAlt').value);
      camPut([c.P[0], c.P[1], groundZ(c.P[0], c.P[1]) + h], c.T); $('tcAltV').textContent = Math.round(h / FT / 5) * 5 + ' ft'; });
    const look = a => { const c = camGet(), dx = c.T[0] - c.P[0], dy = c.T[1] - c.P[1], r = a * D2R;
      camPut(c.P, [c.P[0] + dx * Math.cos(r) - dy * Math.sin(r), c.P[1] + dx * Math.sin(r) + dy * Math.cos(r), c.T[2]]); camShow(); };
    $('tcLookL').onclick = () => look(10); $('tcLookR').onclick = () => look(-10);
    const lift = h => { const c = camGet(); c.P[2] += h; c.T[2] += h; camPut(c.P, c.T); camShow(); };
    $('tcUp').onclick = () => lift(10); $('tcDown').onclick = () => lift(-10);
    $('tcTop').onclick = () => { const c = camGet(); camPut(fromAngles(c.T, c.head, 89, c.d), c.T); camShow(); };
    const slide = (T2, c) => { const gz0 = groundZ(c.T[0], c.T[1]), gz1 = groundZ(T2[0], T2[1]), dz = (isFinite(gz1) && isFinite(gz0)) ? gz1 - gz0 : 0;
      const d = [T2[0] - c.T[0], T2[1] - c.T[1], dz]; camPut([c.P[0] + d[0], c.P[1] + d[1], c.P[2] + d[2]], [T2[0], T2[1], c.T[2] + dz]); camShow(); };
    const step = (fw, rt) => { const c = camGet(), st = +$('tcStep').value; let fx = c.T[0] - c.P[0], fy = c.T[1] - c.P[1]; const L = Math.hypot(fx, fy) || 1; fx /= L; fy /= L;
      slide([c.T[0] + st * (fw * fx + rt * fy), c.T[1] + st * (fw * fy - rt * fx)], c); };
    $('tcFwd').onclick = () => step(1, 0); $('tcBack').onclick = () => step(-1, 0); $('tcLeft').onclick = () => step(0, -1); $('tcRight').onclick = () => step(0, 1);
    let clickArm = false, cDown = null;
    const armShow = () => { $('tcClick').classList.toggle('on', clickArm); $('tcClick').setAttribute('aria-pressed', String(clickArm)); $('tcClick').textContent = clickArm ? 'Now click in the 3D view (click here to cancel)' : 'Click in the view to move there'; };
    $('tcClick').onclick = () => { clickArm = !clickArm; armShow(); };
    renderer.domElement.addEventListener('pointerdown', e => { if (clickArm) cDown = [e.clientX, e.clientY, performance.now()]; }, true);
    renderer.domElement.addEventListener('pointerup', e => { if (!clickArm || !cDown) return; const [x0, y0, t0] = cDown; cDown = null;
      if (Math.hypot(e.clientX - x0, e.clientY - y0) > 5 || performance.now() - t0 > 500) return;
      const hit = pickPoint(e); if (!hit) return; e.stopImmediatePropagation(); const m = toModel(hit); slide([m[0], m[1]], camGet()); clickArm = false; armShow(); }, true);
    controls.addEventListener('change', camShow); camShow();
    $('tmName').onchange = () => { D.name = $('tmName').value.trim(); saveD(D); };
    $('tmAdd').onclick = () => { const q = snap(); const prev = D.stops[D.stops.length - 1];
      q.sec = prev ? Math.min(12, Math.max(3, Math.round(dist(prev, q) / 60 * 2) / 2)) : 0; q.hold = D.stops.length ? 0 : 1;
      D.stops.push(q); const ok = saveD(D); draw(); msg(ok ? 'Added stop ' + D.stops.length + '. Move to the next spot and add it too.' : 'This browser would not save the draft (private window?).'); };
    $('tmPlay').onclick = () => { if (D.stops.length < 2) { msg('Add at least two stops first.'); return; }
      if (tour === '__draft' && kf.on) { kf.on = false; flyBtn.textContent = 'Play tour'; $('tmPlay').textContent = 'Play draft'; return; }
      draftObj = { name: D.name || 'Draft tour', stops: D.stops }; tour = '__draft'; tFlying = false; kfBuild(draftObj); autoRow.hidden = true;
      posLabel.textContent = 'Position in the tour'; note.textContent = 'Playing your draft (' + D.stops.length + ' stops).';
      kf.on = false; kfToggle(); $('tmPlay').textContent = 'Stop draft'; };
    $('tmCopy').onclick = () => { if (!D.stops.length) { msg('No stops to copy.'); return; }
      const r = v => Math.round(v * 10) / 10;
      const txt = '  { name: ' + JSON.stringify(D.name || 'Tour') + ', stops: [\n' + D.stops.map(q => '    ' + JSON.stringify({ p: q.p.map(r), t: q.t.map(r), fov: q.fov, v: q.v, s: q.s, sec: q.sec || 0, hold: q.hold || 0, ...(q.spin ? { spin: q.spin } : {}), ...(q.layers ? { layers: q.layers } : {}) })).join(',\n') + '\n  ] },\n';
      const done = () => msg('Copied. Send it to be added to tours.js, where it becomes a tour everyone can pick.');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => prompt('Copy this tour:', txt)); else prompt('Copy this tour:', txt); };
    $('tmCopyBm').onclick = () => { if (D.stops.length < 2) { msg('Add at least two stops first.'); return; }
      const r = v => Math.round(v * 10) / 10;
      const txt = '  { name: ' + JSON.stringify(D.name || 'Mini tour') + ', stops: [\n' + D.stops.map(q => '    ' + JSON.stringify({ p: q.p.map(r), t: q.t.map(r), fov: q.fov, v: q.v, s: q.s, sec: q.sec || 0, hold: q.hold || 0, ...(q.spin ? { spin: q.spin } : {}), ...(q.layers ? { layers: q.layers } : {}) })).join(',\n') + '\n  ] },\n';
      const done = () => msg('Copied as a bookmark. Send it to be added to bookmarks.js; as the first bookmark it plays when the page opens.');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => prompt('Copy this bookmark:', txt)); else prompt('Copy this bookmark:', txt); };
    $('tmLoad').onclick = () => { if (!/^c:/.test(tour)) { msg('Pick one of the saved tours in the Tour list first.'); return; }
      if (D.stops.length && !confirm('Replace your draft with the tour "' + kfObj().name + '"?')) return;
      const o = kfObj(); D = { name: o.name, stops: o.stops.map(q => ({ ...q })) }; $('tmName').value = D.name; saveD(D); draw(); msg('Loaded "' + o.name + '" into the draft. Copy it again after changes.'); };
    $('tmClear').onclick = () => { if (!D.stops.length || !confirm('Clear the draft tour (' + D.stops.length + ' stops)?')) return; D = { name: '', stops: [] }; $('tmName').value = ''; saveD(D); draw(); msg('Draft cleared.'); };
    draw();
  }
  setTour('Route 3A');
  if (MINI.wait) { const b = MINI.wait; MINI.wait = null;
    const go = () => { if (!/^#cam=/.test(location.hash)) MINI.play(b); };
    (function wait(n) { if (window.__ready || n > 100) setTimeout(go, 600); else setTimeout(() => wait(n + 1), 200); })(0); }
}

if (EDIT && innerWidth >= 900) {
  const KEY = 'gtmEditBox';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
  const save = o => { try { localStorage.setItem(KEY, JSON.stringify({ ...load(), ...o })); } catch (e) {} };
  const box = document.createElement('div'); box.id = 'editBox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Edit tools');
  box.innerHTML = '<div id="ebHead" title="Drag to move; double-click to put it back"><b>Edit tools</b><span class="muted">only you see this</span>' +
    '<button id="ebMin" aria-label="Minimize the edit tools" aria-expanded="true" title="Minimize">&minus;</button></div>' +
    '<div class="tabs" id="ebTabs" role="tablist">' + [['cam', 'Camera'], ['orbit', 'Orbit'], ['tour', 'Tour'], ['bm', 'Bookmarks']]
      .map(([k, t]) => '<button role="tab" data-eb="' + k + '" aria-selected="false">' + t + '</button>').join('') + '</div>' +
    '<div id="ebQuick"><button id="ebAddStop" title="Adds the current view as the next stop of the draft tour (Tour tab)">+ Add this view as a tour stop</button><span id="ebStops" class="muted"></span></div>' +
    '<label class="row" id="ebBlackRow" title="Same as Highlight colors in the Layers tab, switched off"><input type="checkbox" id="ebBlack">Plain colors: black wires, grey steel</label>' +
    '<div id="ebBody"><section data-ebp="cam"></section><section data-ebp="orbit"><div class="muted" id="ebOrbitHint">Click a spot in the 3D view, then press Orbit on its card. These controls set that orbit.</div></section>' +
    '<section data-ebp="tour"></section><section data-ebp="bm"></section></div>';
  document.body.appendChild(box);
  const P = k => box.querySelector('[data-ebp="' + k + '"]');
  P('cam').appendChild($('tmCam'));
  P('orbit').appendChild($('orbAdj')); P('orbit').appendChild($('spotSave').closest('.views')); P('orbit').appendChild($('spotMsg'));
  P('tour').appendChild($('tourMaker'));
  P('bm').appendChild($('bmName').closest('.editonly'));
  $('tourMaker').querySelector('h2').remove();
  const tab = k => { box.querySelectorAll('[data-eb]').forEach(b => { const on = b.dataset.eb === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    box.querySelectorAll('[data-ebp]').forEach(s => s.hidden = s.dataset.ebp !== k); save({ tab: k }); };
  box.querySelectorAll('[data-eb]').forEach(b => b.onclick = () => tab(b.dataset.eb));
  const hint = () => { $('ebOrbitHint').hidden = !!(spot && !spotCard.hidden); };
  new MutationObserver(hint).observe(spotCard, { attributes: true, attributeFilter: ['hidden'] }); hint();
  const stopsShow = () => { const n = $('tmList').querySelectorAll('[data-tg]').length; $('ebStops').textContent = n ? n + (n === 1 ? ' stop' : ' stops') : 'no stops yet'; };
  $('ebAddStop').onclick = () => { $('tmAdd').click(); stopsShow(); const b = $('ebAddStop'); b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 400); };
  new MutationObserver(stopsShow).observe($('tmList'), { childList: true, subtree: true }); stopsShow();
  const blackSync = () => { $('ebBlack').checked = !$('tHi').checked; };
  $('ebBlack').onchange = () => { const hi = $('tHi'); if (hi.checked === $('ebBlack').checked) hi.click(); blackSync(); };
  $('tHi').addEventListener('change', blackSync); blackSync();
  const setMin = m => { box.classList.toggle('min', m); $('ebMin').innerHTML = m ? '&#9633;' : '&minus;'; $('ebMin').setAttribute('aria-expanded', String(!m));
    $('ebMin').setAttribute('aria-label', m ? 'Show the edit tools' : 'Minimize the edit tools'); $('ebMin').title = m ? 'Show' : 'Minimize'; };
  $('ebMin').onclick = () => { const m = !box.classList.contains('min'); setMin(m); save({ min: m }); };
  const head = $('ebHead'); let drag = null;
  const place = (x, y) => { const w = box.offsetWidth; x = Math.max(4, Math.min(innerWidth - w - 4, x)); y = Math.max(4, Math.min(innerHeight - 40, y)); box.style.left = x + 'px'; box.style.top = y + 'px'; box.style.right = 'auto'; };
  head.addEventListener('pointerdown', e => { if (e.button !== 0 || e.target.closest('button')) return; const r = box.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; try { head.setPointerCapture(e.pointerId); } catch (er) {} e.preventDefault(); });
  head.addEventListener('pointermove', e => { if (drag) place(e.clientX - drag.dx, e.clientY - drag.dy); });
  head.addEventListener('pointerup', () => { if (!drag) return; drag = null; save({ x: parseFloat(box.style.left), y: parseFloat(box.style.top) }); });
  head.addEventListener('dblclick', e => { if (e.target.closest('button')) return; box.style.left = box.style.top = box.style.right = ''; save({ x: null, y: null }); });
  $('spotMin').hidden = true; spotCard.classList.remove('min', 'floated'); spotCard.style.left = spotCard.style.top = spotCard.style.width = '';
  document.body.classList.add('editbox');
  const o = load(); tab(o.tab || 'cam'); setMin(!!o.min); if (o.x != null) place(o.x, o.y);
  addEventListener('resize', () => { if (box.style.left) place(parseFloat(box.style.left), parseFloat(box.style.top)); });
}

window.__ready = true;
