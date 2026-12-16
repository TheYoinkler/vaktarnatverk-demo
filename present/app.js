import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
try { await Promise.race([document.fonts.load('700 100px "Space Grotesk"'), document.fonts.load('600 30px Inter'), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}

const ROOM = "da3-vaktarnat-k7q2m9x4";
const W = 1920, H = 1080, FLOOR = 1000;
const stage = document.getElementById('stage'), strip = document.getElementById('strip'), fx = document.getElementById('fx');
let sections = [...strip.querySelectorAll(':scope > section')];
const idx = id => sections.findIndex(s => s.id === id);
const sec = id => sections[idx(id)];

/* =============== renderer =============== */
let K = 1;
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
function fit() {
  K = Math.min(innerWidth / W, innerHeight / H); stage.style.transform = `translate(-50%,-50%) scale(${K})`;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * K); renderer.setSize(W, H, false);
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(22, W / H, .5, 300);
camera.position.set(0, 6.2, 28); camera.lookAt(0, 4.6, 0); camera.updateMatrixWorld();
const hemi = new THREE.HemisphereLight(0xdfe4ff, 0x4a3c6a, 2.0); scene.add(hemi);
const key = new THREE.DirectionalLight(0xfff1e0, 2.4);
key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 70 });
key.shadow.bias = -0.0004; key.shadow.normalBias = .02;
scene.add(key, key.target);
const rim = new THREE.DirectionalLight(0x8fe3ff, 1.4); rim.position.set(6, 6, -8); scene.add(rim, rim.target);
const floorPlane = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), new THREE.ShadowMaterial({ opacity: .3 }));
floorPlane.rotation.x = -Math.PI / 2; floorPlane.receiveShadow = true; scene.add(floorPlane);
const LIGHTS = {
  night: { hemi: [0xdfe4ff, 0x4a3c6a, 2.0], key: [0xfff1e0, 2.4], rim: [0x8fe3ff, 1.4], sh: .3 },
  amber: { hemi: [0xfff2dc, 0x7a5a2a, 2.3], key: [0xffffff, 2.2], rim: [0xffffff, .6], sh: .22 },
  dark: { hemi: [0x6f78a8, 0x1a1626, .9], key: [0xbcd0ff, 1.6], rim: [0xffc46b, 1.6], sh: .45 },
};
function setLights(name) {
  const L = LIGHTS[name] || LIGHTS.night;
  hemi.color.set(L.hemi[0]); hemi.groundColor.set(L.hemi[1]); hemi.intensity = L.hemi[2];
  key.color.set(L.key[0]); key.intensity = L.key[1]; rim.color.set(L.rim[0]); rim.intensity = L.rim[1];
  floorPlane.material.opacity = L.sh;
}

/* =============== slide px ⇄ world =============== */
const _r = new THREE.Raycaster(), _v = new THREE.Vector3(), _p = new THREE.Plane();
function P(px, py, z = 0) {           // slide pixel → world point on the plane z
  _r.setFromCamera(new THREE.Vector2(px / W * 2 - 1, -(py / H * 2 - 1)), camera);
  _p.set(new THREE.Vector3(0, 0, 1), -z);
  return _r.ray.intersectPlane(_p, new THREE.Vector3());
}
function toPx(v) { _v.copy(v).project(camera); return { x: (_v.x + 1) / 2 * W, y: (1 - _v.y) / 2 * H }; }
const PPU = (() => { const a = P(960, FLOOR), b = P(1060, FLOOR); return 100 / (b.x - a.x); })();
// element box relative to its slide, ignoring CSS transforms (entrance animations)
function box(el) {
  if (!el) return null;
  if (!(el instanceof HTMLElement)) el = el.parentElement;
  const s = el.closest('section'); let x = 0, y = 0, e = el;
  while (e && e !== s) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight, cx: x + el.offsetWidth / 2, cy: y + el.offsetHeight / 2 };
}
const mctx = document.createElement('canvas').getContext('2d');
function glyph(el, ch) {           // ink box of one character of a big number, in slide px
  const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize);
  mctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const m = mctx.measureText(ch), b = box(el);
  const lh = cs.lineHeight === 'normal' ? fs * 1.2 : parseFloat(cs.lineHeight);
  const asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent;
  const base = b.y + (lh - (asc + desc)) / 2 + asc;
  return { left: b.x - m.actualBoundingBoxLeft, right: b.x + m.actualBoundingBoxRight, top: base - m.actualBoundingBoxAscent, base, fs, font: mctx.font };
}
function zeroHole(el) {           // the hole inside a big "0"
  const g = glyph(el, '0'); const w = Math.ceil(g.right - g.left) + 20, h = Math.ceil(g.base - g.top) + 20;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  x.font = g.font; x.fillStyle = '#000'; x.textBaseline = 'alphabetic'; x.fillText('0', 10 + (g.left - box(el).x) * -1 + 0, h - 10);
  const col = Math.round(w / 2), d = x.getImageData(col, 0, 1, h).data;
  const ink = r => d[r * 4 + 3] > 128; let r = 0;
  while (r < h && !ink(r)) r++; while (r < h && ink(r)) r++; const holeTop = r;
  while (r < h && !ink(r)) r++; const holeBot = r;
  const off = g.base - (h - 10);
  const mid = Math.round((holeTop + holeBot) / 2), row = x.getImageData(0, mid, w, 1).data; let a = col, b2 = col;
  while (a > 0 && row[a * 4 + 3] <= 128) a--; while (b2 < w - 1 && row[b2 * 4 + 3] <= 128) b2++;
  return { cx: (g.left + g.right) / 2, top: holeTop + off, bottom: holeBot + off, h: holeBot - holeTop, w: b2 - a };
}

/* =============== audio: chibi babble, clicks, bonks =============== */
let AC = null, master = null, muted = false;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = .55; master.connect(AC.destination); } catch (e) { } }
  if (AC && AC.state === 'suspended') AC.resume();
  return AC;
}
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
const VOICES = {
  lina: { base: 560, wave: 'square', step: .075, vol: .16 },
  friend1: { base: 430, wave: 'square', step: .07, vol: .14 },
  friend2: { base: 660, wave: 'triangle', step: .07, vol: .18 },
  friend3: { base: 500, wave: 'square', step: .08, vol: .13 },
  drunk: { base: 150, wave: 'sawtooth', step: .13, vol: .12, slur: true },
  gang: { base: 240, wave: 'square', step: .08, vol: .12 },
  markus: { base: 300, wave: 'square', step: .085, vol: .14 },
};
const SCALE = [0, 2, 4, 5, 7, 9, 12, 14];
function babble(text, voice = 'lina', mood = 'normal') {
  if (voice === 'gang') return text.length * .045;   // the hooded gang only speaks in bubbles, no sound
  if (!audio() || muted) return;
  const v = VOICES[voice] || VOICES.lina; const t0 = AC.currentTime + .02;
  const letters = text.replace(/[^A-Za-zÅÄÖåäö0-9]/g, '');
  let n = Math.min(36, Math.max(2, Math.ceil(letters.length / 2)));
  if (mood === 'fury') n = 24;
  const loud = /[A-Z]{3}/.test(text) || mood === 'fury' || mood === 'yell';
  const fury = mood === 'fury';
  const step = v.step * (mood === 'sad' ? 1.35 : mood === 'fury' ? .95 : loud ? .8 : 1);
  for (let i = 0; i < n; i++) {
    const t = t0 + i * step;
    let semi = SCALE[(Math.random() * SCALE.length) | 0] - 4;
    if (mood === 'sad') semi -= 3 + i * .25;
    if (fury) semi += 2 + (i % 2 ? 4 : 0) + Math.random() * 2 + i * .12;
    if (i === n - 1 && /\?\s*$/.test(text)) semi += 7;
    const f = v.base * Math.pow(2, semi / 12);
    const o = AC.createOscillator(), fl = AC.createBiquadFilter(), g = AC.createGain();
    o.type = fury ? 'square' : (loud && voice === 'lina' ? 'sawtooth' : v.wave); o.frequency.setValueAtTime(f, t);
    if (fury) { o.frequency.setValueAtTime(f * 1.12, t + step * .25); o.frequency.setValueAtTime(f, t + step * .5); }
    o.frequency.exponentialRampToValueAtTime(f * (v.slur ? .7 : .86), t + step * .9);
    fl.type = 'lowpass'; fl.frequency.value = loud ? 4200 : 2600; fl.Q.value = 3;
    o.connect(fl); fl.connect(g); g.connect(master);
    env(g, t, .004, v.vol * (fury ? 1.05 : loud ? 1.6 : 1), step * (fury ? .75 : .85)); o.start(t); o.stop(t + step + .05);
  }
  if (fury) {   // a long angry 'aaargh' to finish the scream
    const t = t0 + n * step, d = .9, f = v.base * Math.pow(2, 9 / 12);
    const o = AC.createOscillator(), lfo = AC.createOscillator(), lg = AC.createGain(), fl = AC.createBiquadFilter(), g = AC.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.15, t + .25); o.frequency.exponentialRampToValueAtTime(f * .7, t + d);
    lfo.frequency.value = 11; lg.gain.value = f * .05; lfo.connect(lg); lg.connect(o.frequency);
    fl.type = 'lowpass'; fl.frequency.value = 2800; fl.Q.value = 4; o.connect(fl); fl.connect(g); g.connect(master);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v.vol * .9, t + .04); g.gain.setValueAtTime(v.vol * .9, t + d * .6); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.start(t); lfo.start(t); o.stop(t + d + .05); lfo.stop(t + d + .05);
    return n * step + d;
  }
  return n * step;
}
function sing() {      // a short, original little tune
  if (!audio() || muted) return 0;
  const tune = [[0, 1], [4, 1], [7, 1], [9, 2], [7, 1], [12, 1], [9, 1], [7, 1], [0, 3]];
  const beat = .2; let t = AC.currentTime + .05;
  for (const [s, b] of tune) {
    const f = 520 * Math.pow(2, s / 12), d = b * beat;
    const o = AC.createOscillator(), lfo = AC.createOscillator(), lg = AC.createGain(), fl = AC.createBiquadFilter(), g = AC.createGain();
    o.type = 'square'; o.frequency.value = f; lfo.frequency.value = 6.5; lg.gain.value = f * .025; lfo.connect(lg); lg.connect(o.frequency);
    fl.type = 'lowpass'; fl.frequency.value = 2200; o.connect(fl); fl.connect(g); g.connect(master);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.12, t + .02); g.gain.setValueAtTime(.12, t + d * .7); g.gain.exponentialRampToValueAtTime(.0001, t + d * .95);
    o.start(t); lfo.start(t); o.stop(t + d); lfo.stop(t + d); t += d;
  }
  return t - AC.currentTime;
}
function noise(dur) { const b = AC.createBuffer(1, Math.ceil(AC.sampleRate * dur), AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = AC.createBufferSource(); s.buffer = b; return s; }
function sfx(kind) {
  if (!audio() || muted) return; const t = AC.currentTime + .005;
  if (kind === 'key') {
    const n = noise(.05), hp = AC.createBiquadFilter(), g = AC.createGain(); hp.type = 'highpass'; hp.frequency.value = 1800;
    n.connect(hp); hp.connect(g); g.connect(master); env(g, t, .002, .35, .035); n.start(t);
    const o = AC.createOscillator(), g2 = AC.createGain(); o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(90, t + .06);
    o.connect(g2); g2.connect(master); env(g2, t, .002, .3, .06); o.start(t); o.stop(t + .08);
  } else if (kind === 'bonk') {
    const o = AC.createOscillator(), g = AC.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(70, t + .4);
    o.connect(g); g.connect(master); env(g, t, .004, .5, .42); o.start(t); o.stop(t + .5);
    const n = noise(.12), lp = AC.createBiquadFilter(), g2 = AC.createGain(); lp.type = 'lowpass'; lp.frequency.value = 900; n.connect(lp); lp.connect(g2); g2.connect(master); env(g2, t, .002, .6, .1); n.start(t);
    const s = AC.createOscillator(), g3 = AC.createGain(); s.type = 'sine'; s.frequency.setValueAtTime(1400, t + .25); s.frequency.exponentialRampToValueAtTime(300, t + 1.0);
    s.connect(g3); g3.connect(master); env(g3, t + .25, .02, .12, .7); s.start(t + .25); s.stop(t + 1.1);
  } else if (kind === 'thud') {
    const o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + .2);
    o.connect(g); g.connect(master); env(g, t, .003, .5, .22); o.start(t); o.stop(t + .3);
  } else if (kind === 'hop') {
    const o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(760, t + .14);
    o.connect(g); g.connect(master); env(g, t, .005, .12, .14); o.start(t); o.stop(t + .2);
  } else if (kind === 'pop') {
    const o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(900 + Math.random() * 500, t); o.frequency.exponentialRampToValueAtTime(1800, t + .06);
    o.connect(g); g.connect(master); env(g, t, .003, .08, .07); o.start(t); o.stop(t + .1);
  } else if (kind === 'scare') {
    const o = AC.createOscillator(), g = AC.createGain(); o.type = 'square'; o.frequency.setValueAtTime(380, t); o.frequency.exponentialRampToValueAtTime(1500, t + .12); o.frequency.exponentialRampToValueAtTime(900, t + .35);
    const fl = AC.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 3000; o.connect(fl); fl.connect(g); g.connect(master); env(g, t, .004, .2, .3); o.start(t); o.stop(t + .45);
    const n = noise(.18), hp = AC.createBiquadFilter(), g2 = AC.createGain(); hp.type = 'highpass'; hp.frequency.value = 2500; n.connect(hp); hp.connect(g2); g2.connect(master); env(g2, t, .002, .25, .12); n.start(t);
  } else if (kind === 'whistle') {
    const o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(2200, t + .6);
    o.connect(g); g.connect(master); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.09, t + .1); g.gain.exponentialRampToValueAtTime(.0001, t + .65); o.start(t); o.stop(t + .7);
  } else if (kind === 'boom') {
    const n = noise(1.2), lp = AC.createBiquadFilter(), g = AC.createGain(); lp.type = 'lowpass'; lp.frequency.value = 700; n.connect(lp); lp.connect(g); g.connect(master); env(g, t, .004, .9, .45); n.start(t);
    for (let k = 0; k < 10; k++) { const c = noise(.03), h = AC.createBiquadFilter(), g2 = AC.createGain(); h.type = 'highpass'; h.frequency.value = 3000; c.connect(h); h.connect(g2); g2.connect(master); const tt = t + .25 + Math.random() * .7; env(g2, tt, .001, .16, .025); c.start(tt); }
  } else if (kind === 'brr') {
    const o = AC.createOscillator(), am = AC.createOscillator(), ag = AC.createGain(), g = AC.createGain(); o.type = 'square'; o.frequency.value = 240; am.frequency.value = 26; ag.gain.value = .5;
    am.connect(ag); ag.connect(g.gain); o.connect(g); g.connect(master); g.gain.value = .04; o.start(t); am.start(t); o.stop(t + .55); am.stop(t + .55);
  } else if (kind === 'beep') {
    const o = AC.createOscillator(), g = AC.createGain(); o.type = 'square'; o.frequency.value = 1320; o.connect(g); g.connect(master); env(g, t, .003, .08, .09); o.start(t); o.stop(t + .12);
  } else if (kind === 'alarm') {
    for (let i = 0; i < 4; i++) { const o = AC.createOscillator(), g = AC.createGain(); o.type = 'square'; o.frequency.value = i % 2 ? 880 : 660; o.connect(g); g.connect(master); env(g, t + i * .18, .005, .07, .16); o.start(t + i * .18); o.stop(t + i * .18 + .18); }
  }
}

/* =============== materials & shapes =============== */
const mats = new Map();
function mat(hex, o = {}) {
  const k = hex + JSON.stringify(o);
  if (!mats.has(k)) { const c = new THREE.Color(hex); mats.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? .62, metalness: o.m ?? 0, emissive: c.clone().multiplyScalar(.07) })); }
  return mats.get(k);
}
const glowMat = (hex, k = 1.6) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), toneMapped: false });
function rbox(w, h, d, m, r = .06) {
  const g = new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - .001, h / 2 - .001, d / 2 - .001));
  const me = new THREE.Mesh(g, typeof m === 'string' ? mat(m) : m); me.castShadow = true; me.receiveShadow = true; return me;
}
function at(o, x, y, z, parent) { o.position.set(x, y, z); parent.add(o); return o; }
function textTex(text, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = color; g.font = '700 92px "Space Grotesk"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/* =============== characters =============== */
const POSES = {
  stand: { by: 0, lL: 0, lR: 0, aL: [0, 0, -.06], aR: [0, 0, .06] },
  floor: { by: -.47, lL: -1.5, lR: -1.5, aL: [.55, 0, -.25], aR: [.55, 0, .25] },
  sit: { by: -.1, lL: -1.45, lR: -1.45, aL: [-.3, 0, -.3], aR: [-.3, 0, .3] },
  point: { aR: [-.25, 0, 2.15], aL: [0, 0, -.12] },
  pointL: { aL: [-.25, 0, -2.15], aR: [0, 0, .12] },
  cheer: { aL: [0, 0, -2.6], aR: [0, 0, 2.6] },
  shiver: { aL: [-1.25, 0, .8], aR: [-1.25, 0, -.8], lean: .08 },
  rub: { aR: [-.35, 0, 2.8], aL: [0, 0, -.12] },
  down: { aL: [.05, 0, .03], aR: [.05, 0, -.03], lean: .2 },
  bow: { aL: [.15, 0, -.05], aR: [.15, 0, .05], lean: .85 },
  threat: { aR: [-2.55, 0, -.15], aL: [-.6, 0, .35], lean: .12 },
  eat: { by: -.47, lL: -1.5, lR: -1.5, aL: [.55, 0, -.25], aR: [-2.5, 0, -.35] },
  fury: { aL: [-1.75, 0, .3], aR: [-1.75, 0, -.3] },
  hip: { aL: [.15, 0, -.62], aR: [.15, 0, .62] },
  mic: { aR: [-2.05, 0, -.55], aL: [-.2, 0, -.5] },
  watch: { aL: [-1.45, 0, .7], aR: [-1.15, 0, -.72] },
  talk: { aL: [-1.9, 0, .85], aR: [0, 0, .08] },
  hug: { aL: [-.95, 0, -1.2], aR: [-.95, 0, 1.2] },
  wave: { aR: [0, 0, 2.5], aL: [0, 0, -.1] },
  think: { aR: [-1.9, 0, -.35], aL: [-1.2, 0, .5] },
  fallen: { by: .2, lL: 0, lR: 0, aL: [0, 0, -1.4], aR: [0, 0, 1.4], fall: -1.45 },
};
class Guard {
  constructor(o = {}) {
    o = Object.assign({ skin: '#F2C29B', hair: '#6B4226', ponytail: true, shirt: '#3D5A99', pants: '#25345C', vest: true, cap: true, voice: 'lina' }, o);
    this.o = o; this.voice = o.voice;
    this.root = new THREE.Group(); scene.add(this.root);
    this.body = new THREE.Group(); this.root.add(this.body);
    const b = this.body;
    const leg = x => { const g = new THREE.Group(); g.position.set(x, .62, 0); b.add(g); at(rbox(.25, .5, .27, o.pants), 0, -.25, 0, g); at(rbox(.29, .15, .4, o.shoe || '#1B2033'), 0, -.53, .05, g); return g; };
    this.legL = leg(-.14); this.legR = leg(.14);
    this.torso = at(rbox(.62, .56, .38, o.shirt, .08), 0, .9, 0, b);
    if (o.vest) {
      at(rbox(.66, .46, .42, '#DDF02E', .07), 0, .93, 0, b);
      for (const y of [.81, .97]) at(rbox(.67, .05, .43, mat('#E4EAF2', { r: .25 }), .02), 0, y, 0, b);
      const t = textTex('SECURITY', '#1B2A55'), mk = (w, h) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, transparent: true }));
      const vb = at(mk(.56, .14), 0, 1.07, -.217, b); vb.rotation.y = Math.PI; at(mk(.3, .075), .14, 1.08, .217, b);
    }
    if (o.jacket) at(rbox(.66, .5, .42, o.jacket, .08), 0, .92, 0, b);
    this.neck = new THREE.Group(); this.neck.position.set(0, 1.17, 0); b.add(this.neck);
    const hd = this.head = at(rbox(.64, .6, .58, o.skin, .1), 0, .32, 0, this.neck);
    // face parts
    this.eyes = [];
    for (const x of [-.14, .14]) { const e = at(rbox(.075, .12, .03, '#1B1E2B', .025), x, .04, .29, hd); this.eyes.push(e); at(new THREE.Mesh(new THREE.BoxGeometry(.025, .03, .012), glowMat('#ffffff', 1.3)), .015, .03, .016, e); }
    const brow = (x, rz, dy) => { const m = at(rbox(.13, .035, .025, o.brow || '#3B2A22', .012), x, .15 + dy, .293, hd); m.rotation.z = rz; return m; };
    this.brows = { neutral: [brow(-.14, 0, 0), brow(.14, 0, 0)], sad: [brow(-.14, .34, .01), brow(.14, -.34, .01)], angry: [brow(-.14, -.38, -.012), brow(.14, .38, -.012)], up: [brow(-.14, .12, .05), brow(.14, -.12, .05)] };
    const red = mat('#7A3B34'), dark = mat('#4A1E1E');
    const smile = at(new THREE.Mesh(new THREE.TorusGeometry(.07, .015, 6, 14, Math.PI), red), 0, -.07, .292, hd); smile.rotation.z = Math.PI;
    const frown = at(new THREE.Mesh(new THREE.TorusGeometry(.07, .015, 6, 14, Math.PI), red), 0, -.135, .292, hd);
    const grin = at(new THREE.Mesh(new THREE.CircleGeometry(.085, 18, Math.PI, Math.PI), dark), 0, -.06, .292, hd);
    const oo = at(rbox(.085, .075, .02, '#4A1E1E', .03), 0, -.11, .292, hd);
    const big = at(rbox(.16, .12, .02, '#4A1E1E', .05), 0, -.12, .292, hd);
    const flat = at(rbox(.13, .025, .02, '#5A2A2A', .01), 0, -.1, .292, hd);
    this.mouths = { smile, frown, grin, o: oo, big, flat };
    for (const x of [-.22, .22]) at(new THREE.Mesh(new THREE.CircleGeometry(.05, 16), mat(o.cheek || '#F08A8A')), x, -.07, .291, hd);
    if (o.nose) at(rbox(.08, .07, .05, o.nose, .03), 0, -.02, .3, hd);
    if (o.stubble) at(rbox(.5, .14, .02, mat('#5B5148'), .03), 0, -.2, .29, hd);
    // hair + headwear
    for (const x of [-.31, .31]) at(rbox(.06, .22, .4, o.hair, .02), x, .12, -.04, hd);
    at(rbox(.66, .3, .08, o.hair, .03), 0, .12, -.28, hd);
    if (o.ponytail) { const p = at(rbox(.16, .34, .14, o.hair, .05), 0, -.02, -.36, hd); p.rotation.x = .4; }
    if (o.cap) { at(rbox(.68, .16, .62, '#1E2A4A', .05), 0, .31, 0, hd); at(rbox(.685, .04, .625, '#DDF02E', .01), 0, .255, 0, hd); at(rbox(.56, .04, .26, '#1E2A4A', .02), 0, .25, .38, hd); }
    else if (o.hood) { at(rbox(.74, .52, .7, o.hood, .14), 0, .22, -.05, hd); at(rbox(.74, .12, .06, o.hood, .03), 0, .43, .31, hd); }
    else if (o.afro) { const af = new THREE.Mesh(new THREE.SphereGeometry(.44, 20, 14), mat(o.afro)); af.scale.set(1, .76, .9); af.position.set(0, .36, -.14); af.castShadow = true; hd.add(af); }
    else if (o.beanie) { at(rbox(.68, .24, .62, o.beanie, .08), 0, .3, 0, hd); at(rbox(.69, .07, .63, mat('#5A1D27'), .03), 0, .2, 0, hd); }
    else at(rbox(.66, .14, .6, o.hair, .05), 0, .3, -.01, hd);
    // arms
    const arm = x => { const g = new THREE.Group(); g.position.set(x, 1.12, 0); b.add(g); at(rbox(.2, .48, .22, o.jacket || o.shirt, .06), 0, -.22, 0, g); at(rbox(.2, .17, .21, o.skin, .06), 0, -.53, 0, g); return g; };
    this.armL = arm(-.41); this.armR = arm(.41);
    if (o.vest) {
      at(rbox(.24, .09, .25, '#2A3148', .02), 0, -.38, 0, this.armL);
      this.watchMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#3DDC97').multiplyScalar(1.6), toneMapped: false });
      at(new THREE.Mesh(new THREE.BoxGeometry(.03, .13, .15), this.watchMat), -.125, -.38, 0, this.armL);
    }
    // props
    this.props = {};
    const mic = new THREE.Group(); at(rbox(.07, .26, .07, mat('#2A2F45', { m: .4, r: .3 }), .03), 0, 0, 0, mic); at(new THREE.Mesh(new THREE.SphereGeometry(.075, 16, 12), mat('#C7CEDD', { m: .6, r: .35 })), 0, .17, 0, mic);
    mic.position.set(0, -.62, .06); mic.rotation.x = Math.PI; this.armR.add(mic); mic.visible = false; this.props.mic = mic;
    const bottle = new THREE.Group(); at(rbox(.1, .24, .1, mat('#1F6B44', { r: .2 }), .03), 0, 0, 0, bottle); at(rbox(.045, .1, .045, mat('#1F6B44', { r: .2 }), .015), 0, .16, 0, bottle);
    bottle.position.set(0, -.68, .05); bottle.rotation.x = Math.PI; this.armR.add(bottle); bottle.visible = false; this.props.bottle = bottle;
    const pop = new THREE.Group();
    for (let k = 0; k < 4; k++) at(rbox(.075, .3, .3, k % 2 ? '#FFFFFF' : '#E23D3D', .01), 0, 0, 0, pop).position.set(0, 0, 0);
    pop.children.forEach((m, k) => { m.position.set(0, 0, -.11 + k * .075); m.geometry = new RoundedBoxGeometry(.3, .3, .075, 2, .01); });
    for (let k = 0; k < 9; k++) at(new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 6), mat('#FFE9A8')), -.1 + (k % 3) * .1, .17 + (k > 5 ? .04 : 0), -.1 + Math.floor(k / 3) * .1, pop);
    pop.position.set(.12, .62, .36); pop.scale.setScalar(1.35); this.body.add(pop); pop.visible = false; this.props.popcorn = pop;
    const knife = new THREE.Group(); at(rbox(.06, .14, .07, '#2A2020', .02), 0, 0, 0, knife); at(rbox(.025, .3, .08, mat('#D8DDE6', { m: .8, r: .25 }), .01), 0, .21, 0, knife);
    knife.position.set(0, -.62, .02); knife.rotation.x = Math.PI; this.armR.add(knife); knife.visible = false; this.props.knife = knife;
    const bat = new THREE.Group(); at(rbox(.07, .62, .07, '#8A5A2B', .03), 0, .26, 0, bat); at(rbox(.1, .3, .1, '#9C6A36', .045), 0, .5, 0, bat);
    bat.position.set(0, -.6, .02); bat.rotation.x = Math.PI; this.armR.add(bat); bat.visible = false; this.props.bat = bat;
    this.root.traverse(m => { if (m.isMesh) m.castShadow = true; });
    // state
    this.pose = 'stand'; this.cur = {}; this.yaw = 0; this.yawT = 0; this.look = { x: 0, y: 0 }; this.phase = 0; this.t = Math.random() * 10;
    this.moving = null; this.hop = null; this.jumpT = -1; this.blinkT = 2; this.shake = 0; this.sway = 0; this.eyeOpen = 1; this.bob = 0; this.press = 0; this.wave = false;
    this.setFace('happy');
  }
  setFace(f) {
    const F = { happy: ['neutral', 'smile', 1], joy: ['up', 'grin', .35], sad: ['sad', 'frown', 1], angry: ['angry', 'flat', 1], fury: ['angry', 'big', 1], pain: ['sad', 'o', .12],
      worried: ['sad', 'o', 1], sing: ['up', 'big', .4], surprised: ['up', 'o', 1.25], drunk: ['sad', 'flat', .45], content: ['neutral', 'smile', .6], think: ['up', 'flat', 1] }[f] || ['neutral', 'smile', 1];
    for (const [k, v] of Object.entries(this.brows)) v.forEach(m => m.visible = k === F[0]);
    for (const [k, m] of Object.entries(this.mouths)) m.visible = k === F[1];
    this.eyeOpen = F[2]; this.faceName = f;
  }
  setWatch(hex) { this.watchMat?.color.set(hex).multiplyScalar(1.6); }
  place(x, y, z = 0, yaw = this.yaw) { this.root.position.set(x, y, z); this.yaw = this.yawT = yaw; this.moving = null; this.hop = null; }
  face(y) { this.yawT = y; }
  faceTo(x) { this.yawT = x > this.root.position.x ? Math.PI / 2 : -Math.PI / 2; }
  walkTo(x, speed = 13, z = this.root.position.z) { return new Promise(res => { this.moving = { x, z, speed, res }; }); }
  hopTo(x, y, dur = .55, h = .9) { const p = this.root.position; return new Promise(res => { this.hop = { x0: p.x, y0: p.y, x1: x, y1: y, t: 0, dur, h, res }; }); }
  jump() { this.jumpT = 0; return wait(.62); }
  update(dt) {
    this.t += dt; const c = this.cur;
    const T = Object.assign({ by: 0, lL: 0, lR: 0, aL: [0, 0, -.06], aR: [0, 0, .06], lean: 0, fall: 0 }, POSES[this.pose] || {});
    if (POSES[this.pose] && !('by' in POSES[this.pose])) T.by = 0;
    let swing = 0, tuck = 0;
    const p = this.root.position;
    if (this.moving) {
      const m = this.moving, dx = m.x - p.x, dz = m.z - p.z, dist = Math.hypot(dx, dz), step = Math.min(dist, m.speed * dt);
      if (dist > .01) { p.x += dx / dist * step; p.z += dz / dist * step; if (Math.abs(dx) > .02) this.yawT = Math.atan2(dx, dz); }
      this.speed = m.speed; this.phase += step * Math.PI * 2 / (1.5 * this.root.scale.x * (m.speed > 8 ? 1.3 : 1));
      if (dist - step <= .01) { p.x = m.x; p.z = m.z; this.moving = null; this.speed = 0; m.res(); }
    }
    if (this.hop) {
      const h = this.hop; h.t += dt; const u = Math.min(1, h.t / h.dur);
      p.x = h.x0 + (h.x1 - h.x0) * u; p.y = h.y0 + (h.y1 - h.y0) * u + Math.sin(u * Math.PI) * h.h * this.root.scale.x;
      tuck = Math.sin(u * Math.PI);
      if (Math.abs(h.x1 - h.x0) > .05) this.yawT = Math.atan2(h.x1 - h.x0, 0);
      if (u >= 1) { this.hop = null; h.res(); }
    }
    c.ws = damp(c.ws ?? 0, this.moving ? 1 : 0, 10, dt);
    swing = Math.sin(this.phase) * (this.speed > 8 ? 1.0 : .75) * c.ws;
    let dy = ((this.yawT - this.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    this.yaw += dy * (1 - Math.exp(-12 * dt)); this.root.rotation.y = this.yaw;
    const L = (k, v, r = 9) => c[k] = damp(c[k] ?? v, v, r, dt);
    L('by', T.by); L('lL', T.lL); L('lR', T.lR); L('lean', T.lean); L('fall', T.fall, 7);
    ['aL', 'aR'].forEach(a => T[a].forEach((v, i) => L(a + i, v)));
    if (this.jumpT >= 0) { this.jumpT += dt; const u = this.jumpT / .62; if (u >= 1) this.jumpT = -1; else { tuck = Math.max(tuck, Math.sin(u * Math.PI)); this.body.position.y = 0; } }
    const jy = this.jumpT >= 0 ? Math.sin(this.jumpT / .62 * Math.PI) * .75 : 0;
    const bob = Math.abs(Math.sin(this.phase)) * .09 * c.ws + Math.max(0, Math.sin(this.t * 10)) * .06 * this.bob;
    this.body.position.y = c.by + jy + bob;
    this.body.rotation.x = (this.speed > 8 ? .22 : .12) * c.ws + c.lean + c.fall;
    this.body.rotation.z = Math.sin(this.t * 1.7) * this.sway * .12;
    this.body.position.x = (Math.random() - .5) * this.shake * .06;
    this.torso.scale.y = 1 + .015 * Math.sin(this.t * 2.1);
    this.legL.rotation.x = c.lL + swing - tuck * .7; this.legR.rotation.x = c.lR - swing - tuck * .7;
    const pr = this.press > 0 ? Math.sin(this.press * Math.PI) * .25 : 0;
    const wv = this.wave ? Math.sin(this.t * 9) * .35 : 0;
    const rubv = this.pose === 'rub' ? Math.sin(this.t * 11) * .12 : 0;
    this.armL.rotation.set(c.aL0 - swing * .9 + pr, c.aL1, c.aL2 - tuck * .9);
    this.armR.rotation.set(c.aR0 + swing * .9 + rubv, c.aR1, c.aR2 + tuck * .9 + wv);
    if (this.press > 0) this.press = Math.max(0, this.press - dt * 5);
    c.lx = damp(c.lx ?? 0, this.look.x, 5, dt); c.ly = damp(c.ly ?? 0, this.look.y, 5, dt);
    this.neck.rotation.x = c.lx + Math.sin(this.t * 1.3) * .02;
    this.neck.rotation.y = c.ly + Math.sin(this.t * .7) * .04 * (1 - c.ws);
    this.neck.rotation.z = Math.sin(this.t * 1.7 + 1) * this.sway * .1;
    this.blinkT -= dt; const bl = this.blinkT < 0 && this.blinkT > -.12 ? .12 : 1;
    if (this.blinkT < -.12) this.blinkT = 2.2 + Math.random() * 2.5;
    c.eye = damp(c.eye ?? 1, this.eyeOpen, 12, dt);
    this.eyes.forEach(e => e.scale.y = Math.min(c.eye, bl));
  }
  headPx(side = 0) { const h = new THREE.Vector3(); this.head.getWorldPosition(h); h.y += .55 * this.root.scale.x; h.x += side * .4 * this.root.scale.x; return toPx(h); }
}
function wait(s) { return new Promise(r => setTimeout(r, s * 1000)); }

const lina = new Guard();
const drunk = new Guard({ vest: false, cap: false, beanie: '#8B2E3B', shirt: '#6B5B45', jacket: '#5A4A3A', pants: '#3A3F4F', hair: '#4A3B2E', ponytail: false, skin: '#E8B48F', cheek: '#E0646A', nose: '#D9666B', stubble: true, voice: 'drunk', brow: '#4A3B2E' });
drunk.setFace('drunk'); drunk.props.bottle.visible = true; drunk.root.visible = false;
const friends = [
  new Guard({ skin: '#D99A6C', hair: '#1E1A1A', ponytail: false, voice: 'friend1' }),
  new Guard({ skin: '#F6D2B0', hair: '#A0522D', ponytail: true, voice: 'friend2' }),
  new Guard({ skin: '#9A6440', hair: '#2A1F33', ponytail: false, voice: 'friend3' }),
];
friends.forEach(f => f.root.visible = false);
const GANG_LOOK = [['#2A2D3A', '#C68A5E'], ['#3A2433', '#F0C4A0'], ['#1F3330', '#8A5A3C'], ['#33302A', '#E5B08A']];
const gang = GANG_LOOK.map(([h, sk]) => new Guard({ vest: false, cap: false, hood: h, shirt: h, jacket: h, pants: '#1E2130', hair: '#1E1A1A', ponytail: false, skin: sk, voice: 'gang', brow: '#1E1A1A' }));
gang.forEach(g => { g.root.visible = false; g.setFace('angry'); });
const markus = new Guard({ vest: false, cap: false, afro: '#7A746F', hair: '#7A746F', ponytail: false, skin: '#F2C29B', shirt: '#2F7F7A', pants: '#4A4F63', voice: 'markus', brow: '#4A3B32', cheek: '#F2C29B' });
markus.root.visible = false;
const everyone = [lina, drunk, ...friends, ...gang, markus];
const chair = new THREE.Group(); {
  const red = mat('#A8232C', { r: .85 }), dark = mat('#2A1F2A');
  at(rbox(.86, .22, .78, red, .08), 0, .04, 0, chair);            // seat cushion
  at(rbox(.86, 1.0, .18, red, .08), 0, .5, -.42, chair);          // backrest
  for (const x of [-.5, .5]) { at(rbox(.12, .1, .8, dark, .04), x, .32, -.02, chair); at(rbox(.12, .36, .12, dark, .03), x, .14, .3, chair); }
  at(rbox(1.1, .1, .9, dark, .03), 0, -.12, -.02, chair);
  chair.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  scene.add(chair); chair.visible = false;
}
const S = 1.55;                  // Lina's normal size
everyone.forEach(g => g.root.scale.setScalar(S));
const fy = py => P(960, py).y;   // world y of a slide pixel row
const wx = (px, py = FLOOR) => P(px, py).x;

/* =============== speech bubbles & effects =============== */
const bubbles = new Map();
function say(who, text, o = {}) {
  hush(who);
  const el = document.createElement('div'); el.className = 'bubble' + (o.kind ? ' ' + o.kind : '') + (o.big ? ' big' : ''); fx.appendChild(el);
  const b = { el, who, o, shown: 0 }; bubbles.set(who, b); place(b);
  const dur = babble(text, who.voice, o.mood || (o.kind === 'yell' ? 'yell' : 'normal')) || text.length * .03;
  const per = Math.min(.04, Math.max(.012, (dur || 1) / Math.max(1, text.length)));
  let i = 0; const tick = () => { if (bubbles.get(who) !== b) return; el.textContent = text.slice(0, ++i); place(b); if (i < text.length) b.timer = setTimeout(tick, per * 1000); };
  tick();
  if (o.hold) setTimeout(() => { if (bubbles.get(who) === b) hush(who); }, (dur + o.hold) * 1000);
  return wait((dur || 1) + .15);
}
function hush(who) { const b = bubbles.get(who); if (!b) return; bubbles.delete(who); clearTimeout(b.timer); b.el.classList.add('out'); setTimeout(() => b.el.remove(), 260); }
function hushAll() { [...bubbles.keys()].forEach(hush); }
function place(b) {
  const h = b.who.headPx(); const r = b.el.getBoundingClientRect(), w = r.width / K, hh = r.height / K;
  const left = b.o.right ? h.x + (b.o.dx ?? 60) : h.x - (b.o.tail ?? 70);
  b.el.style.left = Math.max(20, Math.min(W - w - 20, left)) + 'px';
  b.el.style.top = Math.max(20, h.y - hh - (b.o.dy ?? 30)) + 'px';
  const tail = Math.max(30, Math.min(w - 30, h.x - parseFloat(b.el.style.left)));
  b.el.style.setProperty('--tail', (b.o.right ? 50 : tail) + 'px');
}
function floatFx(chars, who = lina, n = 5, color = '#FF6B8A') {
  for (let i = 0; i < n; i++) setTimeout(() => {
    const h = who.headPx(); const e = document.createElement('div'); e.className = 'fxitem'; e.textContent = chars[i % chars.length];
    e.style.left = (h.x - 20 + (Math.random() - .5) * 120) + 'px'; e.style.top = (h.y - 30) + 'px'; e.style.color = color; e.style.setProperty('--dx', ((Math.random() - .5) * 120) + 'px');
    fx.appendChild(e); sfx('pop'); setTimeout(() => e.remove(), 1900);
  }, i * 260);
}
let dizzyEl = null;
function dizzy(on) {
  if (dizzyEl) { dizzyEl.remove(); dizzyEl = null; }
  if (!on) return; dizzyEl = document.createElement('div'); dizzyEl.className = 'dizzy';
  dizzyEl.innerHTML = '<i>★</i><i style="animation-delay:-.37s">✦</i><i style="animation-delay:-.74s">★</i>'; fx.appendChild(dizzyEl);
}
function clearFx() { hushAll(); dizzy(false); fx.querySelectorAll('.fxitem').forEach(e => e.remove()); }

/* =============== the stops =============== */
const alive = tk => tk === token;
const q = (id, s) => sec(id).querySelector(s);
const kbText = '“Less is more” – Markus Lahtinen (2026)';
let kbLoop = 0;
const STOPS = {
  cover: { spot: () => 1520, arrive: async () => { lina.pose = 'floor'; lina.face(-2.6); lina.look = { x: -.62, y: .25 }; } },
  zero: { spot: () => zeroSpot('zero0'), enter: tk => intoZero('zero0', tk), leave: async () => outOfZero() },
  risk: { light: 'amber', light2: true, floor: () => glyph(q('risk', '#thirteen'), '1').base, enter: tk => bonk(tk), leave: async (tk, fwd) => { dizzy(false); lina.setFace('happy'); lina.pose = 'stand'; if (!fwd) return; const g = glyph(q('risk', '#thirteen'), '13'); sfx('hop'); await lina.hopTo(wx(g.right + 330, g.base), fy(g.base), .8, 2.4); } },
  alone: { spot: () => 1430,
    arrive: async tk => { lina.pose = 'shiver'; lina.setFace('sad'); lina.face(.15); lina.shake = .35; lina.look = { x: .2, y: 0 };
    surround(tk);
    while (alive(tk)) { await wait(2.2 + Math.random() * 1.5); if (!alive(tk)) break; lina.shake = 1; await wait(.5); lina.shake = .35; } } },
  gap: { light: 'amber', light2: true, spot: () => 480, enter: tk => zoomIn(tk), leave: async () => zoomOut(),
    arrive: async () => { lina.face(.25); lina.setFace('happy'); },
    steps: [
      tk => pain(0, 'sad', 'stand', 'Too much administrative work at the end of the shift!', 'sad'),
      tk => pain(1, 'angry', 'hip', 'I need to remember all the details!', 'normal'),
      tk => pain(2, 'sad', 'down', 'It’s so hard to document during the shift…', 'sad'),
      tk => pain(3, 'fury', 'fury', 'I DON’T EVEN GET PAID', 'fury', 'yell'),
    ] },
  invisible: { spot: () => 1450, arrive: async tk => { lina.face(-.5); lina.setFace('happy'); lina.look = { x: -.2, y: .3 };
    { const gh = sec('invisible').querySelector('.chip.ghost'); const t0 = performance.now();   // wait until the invisible shift is actually showing
      while (alive(tk) && gh && parseFloat(getComputedStyle(gh).opacity) < .16 && performance.now() - t0 < 6000) await wait(.05); }
    if (!alive(tk)) return;
    sfx('scare'); lina.setFace('surprised'); lina.pose = 'cheer'; lina.shake = 2.5; lina.jump(); floatFx(['!', '!!'], lina, 2, '#FF6B6F');
    await wait(.7); if (!alive(tk)) return; lina.shake = .3; lina.pose = 'shiver'; await wait(.8); if (!alive(tk)) return; lina.shake = 0; lina.pose = 'stand';
    lina.setFace('worried'); lina.look = { x: -.5, y: 0 };
    while (alive(tk)) { lina.look = { x: -.55, y: .5 }; await wait(1.8); if (!alive(tk)) break; lina.look = { x: -.55, y: -.5 }; await wait(1.8); } } },
  join: { spot: () => { const b = box(q('join', '.qrcard')); return b.x - 150; }, arrive: async tk => { lina.face(.15); await lina.jump(); if (!alive(tk)) return; sfx('hop');
    lina.face(.45); lina.pose = 'point'; lina.look = { x: -.2, y: .5 }; lina.setFace('joy'); await wait(.3); say(lina, 'Scan it!', { hold: 2.5 }); } },
  scenario: { light: 'amber', light2: true, spot: () => 1080, arrive: async tk => { lina.faceTo(wx(1420)); lina.setFace('surprised'); lina.look = { x: 0, y: .6 }; await wait(.4); if (alive(tk)) say(lina, 'Hm? The door is open…', { hold: 2 }); },
    steps: [tk => enterDoor(tk)] },
  inside: { light: 'dark', spot: () => 760, enter: tk => fromDoor(tk), arrive: tk => drunkScene(tk), leave: async () => { drunk.root.visible = false; } },
  write: { scale: () => 1.05, enter: tk => toKeyboard(tk), leave: async (tk, fwd) => { kbLoop++; lina.pose = 'stand'; sfx('hop'); await lina.hopTo(lina.root.position.x + (fwd ? 1.2 : -1.2), fy(FLOOR), .5, .8); ground = fy(FLOOR); } },
  speak: { spot: () => 1000, arrive: tk => singSong(tk), leave: async () => { lina.props.mic.visible = false; lina.bob = 0; } },
  results: { spot: () => 960, arrive: async tk => { lina.pose = 'think'; lina.setFace('think'); lina.look = { x: -.35, y: 0 }; await wait(.5); if (alive(tk)) say(lina, 'Hmm… which was faster?', { hold: 2.5 }); },
    steps: [async tk => {
      // 1st press: reveal the audience's votes
      hushAll(); votesShown = true; renderVotes(true);
      const w = VOTES.write, sp = VOTES.speak; lina.pose = 'stand'; lina.look = { x: -.4, y: 0 };
      await wait(1.0); if (!alive(tk)) return;
      if (w + sp === 0) { lina.setFace('worried'); say(lina, 'No votes yet?', { hold: 2 }); return; }
      if (sp > w) { lina.setFace('joy'); lina.pose = 'cheer'; sfx('hop'); await lina.jump(); say(lina, 'You picked speaking!', { hold: 2.2 }); }
      else if (w > sp) { lina.setFace('surprised'); say(lina, 'Writing?! Really?', { hold: 2.2 }); }
      else { lina.setFace('think'); lina.pose = 'think'; say(lina, 'A tie!', { hold: 2 }); }
    }, async tk => {
      hushAll(); sec('results').classList.add('stats-on'); lina.pose = 'stand'; lina.setFace('surprised'); lina.look = { x: -.4, y: 0 };
      await lina.walkTo(wx(1720), 9); if (!alive(tk)) return; lina.face(-.35);
      await wait(.9); if (!alive(tk)) return; lina.setFace('joy'); lina.pose = 'cheer'; sfx('hop'); await lina.jump(); if (!alive(tk)) return;
      floatFx(['★', '♪', '★'], lina, 3, '#B47CFF'); await say(lina, 'Talking wins – 3× faster!', { hold: 2.5 }); if (alive(tk)) lina.pose = 'point';
    }],
    leave: async () => { } },   // numbers stay visible while she walks off; reset when the slide is shown again
  watch: { spot: () => 300, arrive: async () => { lina.face(.3); lina.setFace('happy'); },
    steps: [tk => watchStep(0, tk), tk => watchStep(1, tk), tk => watchStep(2, tk)], leave: async () => { sec('watch').classList.remove('focus'); lina.setWatch('#3DDC97'); } },
  video: { scale: () => 1.45, spot: () => 230, arrive: async tk => { lina.pose = 'floor'; lina.face(1.95);
    chair.visible = true; chair.position.copy(lina.root.position); chair.position.y += .12 * lina.root.scale.x; chair.rotation.y = 1.95; chair.scale.setScalar(lina.root.scale.x); lina.root.position.y += .3 * lina.root.scale.x; lina.look = { x: -.2, y: 0 }; lina.props.popcorn.visible = true; const v = document.getElementById('vid'); try { v.currentTime = 0; v.play().catch(() => { }); } catch (e) { } munch(tk); },
    leave: async () => { document.getElementById('vid').pause(); lina.props.popcorn.visible = false; lina.pose = 'stand'; lina.face(1.57); sfx('hop');
      const y0 = lina.root.position.y, x0 = lina.root.position.x; await tween(.5, u => { lina.root.position.y = y0 + (fy(FLOOR) - y0) * u + Math.sin(u * Math.PI) * 1.1; lina.root.position.x = x0 + 1.2 * u; }); ground = fy(FLOOR); } },
  compare: { spot: () => cmpX(0, 'they'), arrive: tk => cmpThey(0, tk), steps: [tk => cmpWe(0, tk), tk => cmpThey(1, tk), tk => cmpWe(1, tk), tk => cmpThey(2, tk), tk => cmpWe(2, tk)] },
  value: { spot: () => whoBox(0).cx - 240, arrive: tk => jumpBox(0, tk), steps: [tk => jumpBox(1, tk), tk => jumpBox(2, tk)],
    leave: async (tk, fwd) => { lina.pose = 'stand'; sfx('hop'); const b = whoBox(fwd ? 2 : 0); await lina.hopTo(wx(fwd ? b.x + b.w + 80 : b.x - 80), fy(FLOOR), .6, 1.2); ground = fy(FLOOR); } },
  report: { spot: () => zeroSpot('zero1'), enter: tk => intoZero('zero1', tk), steps: [tk => finale(tk)],
    leave: async () => { sec('report').classList.remove('lift', 'thanks-on'); [...friends, ...gang, markus, drunk].forEach(f => { f.root.visible = false; f.wave = false; f.bob = 0; }); await outOfZero(); } },
};

/* ---------- choreography helpers ---------- */
function holeScale(id) { const h = zeroHole(document.getElementById(id)); return Math.max(.5, Math.min(1.7, h.h / PPU / 1.15, h.w / PPU / 1.05)); }
function zeroSpot(id) { const sec_ = document.getElementById(id).closest('section'); let r = 0; sec_.querySelectorAll('.zq, .zlabel, .zmore, .zlog').forEach(e => { const b = box(e); r = Math.max(r, b.x + b.w); }); return Math.min(1660, Math.max(r + 140, 600)); }
function tween(dur, fn) { const t0 = performance.now(); return new Promise(r => { const f = () => { const u = Math.min(1, (performance.now() - t0) / (dur * 1000)); fn(u); u < 1 ? requestAnimationFrame(f) : r(); }; f(); }); }
async function intoZero(id, tk) {
  const el = document.getElementById(id), h = zeroHole(el), s = holeScale(id);
  lina.root.scale.setScalar(S); ground = fy(FLOOR);
  const k = sections.indexOf(el.closest('section')); if (k >= 0) playSlide(k);   // show the 0 and text right away
  const t0 = performance.now();
  await lina.walkTo(wx(zeroSpot(id)), 13); if (!alive(tk)) return;
  // stop, turn to the big zero and look up at it
  lina.faceTo(wx(h.cx)); lina.setFace('surprised'); lina.look = { x: -.5, y: 0 };
  await wait(.9); if (!alive(tk)) return;
  lina.setFace('happy');
  await wait(Math.max(.6, 3.2 - (performance.now() - t0) / 1000)); if (!alive(tk)) return;   // text settles ~1.5 s before the jump
  lina.setFace('joy'); lina.pose = 'cheer'; sfx('hop');
  const p0 = lina.root.position.clone(), x1 = wx(h.cx, h.bottom), y1 = P(h.cx, h.bottom).y - .39 * s + .02;
  await tween(1.05, u => {
    const e = ease(u);
    lina.root.position.x = p0.x + (x1 - p0.x) * e;
    lina.root.position.y = p0.y + (y1 - p0.y) * e + Math.sin(u * Math.PI) * 2.6;
    lina.root.scale.setScalar(S + (s - S) * e);
  }); if (!alive(tk)) return;
  ground = y1; lina.pose = 'sit'; lina.face(0); lina.look = { x: .05, y: 0 }; lina.setFace('content'); sfx('thud');
}
async function outOfZero() {
  if (lina.root.scale.x === S) return;
  lina.pose = 'stand'; sfx('hop');
  const p0 = lina.root.position.clone(), s0 = lina.root.scale.x, x1 = p0.x + 1.6, y1 = fy(FLOOR);
  await tween(.6, u => {
    const e = ease(u);
    lina.root.position.x = p0.x + (x1 - p0.x) * e;
    lina.root.position.y = p0.y + (y1 - p0.y) * e + Math.sin(u * Math.PI) * 1.0;
    lina.root.scale.setScalar(s0 + (S - s0) * e);
  });
  ground = y1;
}
async function bonk(tk) {
  const el = q('risk', '#thirteen'), g = glyph(el, '1'), base = g.base, s = lina.root.scale.x;
  lina.root.position.y = fy(base); ground = fy(base);
  const hit = P(g.left, base).x - .3 * s;
  await lina.walkTo(hit, 13); if (!alive(tk)) return;
  sfx('bonk'); lina.setFace('pain'); lina.pose = 'fallen';
  const x0 = lina.root.position.x; const t0 = performance.now();
  await new Promise(r => { const f = () => { const u = Math.min(1, (performance.now() - t0) / 260); lina.root.position.x = x0 - .55 * s * Math.sin(u * Math.PI / 2); u < 1 ? requestAnimationFrame(f) : r(); }; f(); });
  sfx('thud'); dizzy(true); await wait(1.1); if (!alive(tk)) return;
  lina.pose = 'stand'; await wait(.45); if (!alive(tk)) return;
  lina.face(.5); lina.pose = 'rub'; lina.setFace('pain'); lina.look = { x: .1, y: 0 };
  say(lina, 'Ouch…', { mood: 'sad', hold: 1.6 });
}
async function zoomIn(tk) {
  await lina.walkTo(wx(480), 13); if (!alive(tk)) return;
  lina.face(.25); const t0 = performance.now(), s0 = lina.root.scale.x, y0 = lina.root.position.y, x0 = lina.root.position.x;
  const s1 = 6.4, y1 = fy(1520), x1 = wx(470, 1520);
  await new Promise(r => { const f = () => { const u = ease(Math.min(1, (performance.now() - t0) / 700)); lina.root.scale.setScalar(s0 + (s1 - s0) * u); lina.root.position.y = y0 + (y1 - y0) * u; lina.root.position.x = x0 + (x1 - x0) * u; u < 1 ? requestAnimationFrame(f) : r(); }; f(); });
  ground = y1;
}
async function zoomOut() {
  hushAll(); lina.shake = 0; lina.pose = 'stand'; lina.setFace('happy');
  const t0 = performance.now(), s0 = lina.root.scale.x, y0 = lina.root.position.y, x0 = lina.root.position.x, s1 = S, y1 = fy(FLOOR), x1 = wx(700);
  await new Promise(r => { const f = () => { const u = ease(Math.min(1, (performance.now() - t0) / 550)); lina.root.scale.setScalar(s0 + (s1 - s0) * u); lina.root.position.y = y0 + (y1 - y0) * u; lina.root.position.x = x0 + (x1 - x0) * u; u < 1 ? requestAnimationFrame(f) : r(); }; f(); });
  ground = y1;
}
async function pain(i, face, pose, text, mood, kind) {
  lina.setFace(face); lina.pose = pose; lina.shake = face === 'fury' ? 3.5 : 0;
  lina.look = pose === 'down' ? { x: .35, y: .2 } : { x: 0, y: .25 };
  sec('gap').querySelectorAll('.pain')[i].classList.add('on');
  await say(lina, text, { big: true, right: true, dx: 90, dy: -40, mood, kind });
}
async function enterDoor(tk) {
  hushAll(); lina.setFace('happy'); lina.look = { x: 0, y: 0 };
  await lina.walkTo(wx(1420), 7); if (!alive(tk)) return;
  lina.face(Math.PI); await wait(.35); if (!alive(tk)) return;
  canvas.style.transition = 'opacity .45s'; lina.walkTo(lina.root.position.x, 3, -1.6); canvas.style.opacity = 0;
  await wait(.55); if (!alive(tk)) return;
  go(cur + 1, { door: true });
}
async function fromDoor(tk) {
  drunk.root.visible = true; drunk.place(wx(1250), fy(FLOOR), 0, -.4); drunk.sway = 1;
  lina.place(wx(160), fy(FLOOR), -1.2, 0); lina.setFace('happy');
  canvas.style.opacity = 1; await lina.walkTo(wx(160), 6, 0); if (!alive(tk)) return;
  await lina.walkTo(wx(760), 7);
}
async function drunkScene(tk) {
  lina.face(.9); lina.setFace('surprised'); lina.look = { x: 0, y: .3 };
  await say(lina, 'Hey!', { kind: 'yell', hold: .6 }); if (!alive(tk)) return;
  drunk.face(-1.1); await wait(.5); if (!alive(tk)) return;
  lina.setFace('angry'); lina.face(.3); lina.pose = 'point'; lina.look = { x: 0, y: -.3 };
  await say(lina, 'You can’t be here!', { kind: 'yell', hold: 1.2 }); if (!alive(tk)) return;
  await wait(.4); hush(lina);
  await say(drunk, 'Alright, alright… kids these days…', { kind: 'dark', mood: 'sad', hold: 1.2 }); if (!alive(tk)) return;
  lina.pose = 'hip'; lina.setFace('angry');
  drunk.face(Math.PI / 2); await drunk.walkTo(wx(2150), 2.2); drunk.root.visible = false; hush(drunk);
  if (!alive(tk)) return; lina.pose = 'stand'; lina.setFace('content'); lina.face(0);
}
function keyEls() { return [...sec('write').querySelectorAll('.kbrow[data-row="0"] .key')]; }
async function toKeyboard(tk) {
  const keys = keyEls(), k0 = box(keys[0]);
  await lina.walkTo(wx(k0.cx - 160), 13); if (!alive(tk)) return;
  const top = k0.y; sfx('hop'); await lina.hopTo(wx(k0.cx, top), fy(top), .55, 1.3); if (!alive(tk)) return;
  ground = fy(top); hitKey(keys[0]);
  typeLoop(tk, keys, top);
}
async function typeLoop(tk, keys) {
  const top = box(keys[0]).y;
  const my = ++kbLoop; let last = 0; const out = document.getElementById('kbtext'); out.textContent = '';
  while (alive(tk) && kbLoop === my && out.textContent.length < kbText.length) {
    let n; do { n = (Math.random() * keys.length) | 0; } while (n === last); last = n;
    const b = box(keys[n]); await lina.hopTo(wx(b.cx, top), fy(top), .42, .7); if (!alive(tk) || kbLoop !== my) break;
    hitKey(keys[n]); out.textContent = kbText.slice(0, out.textContent.length + 2 + ((Math.random() * 3) | 0));
    await wait(.08);
  }
  if (alive(tk) && kbLoop === my) { lina.face(0); lina.pose = 'cheer'; lina.setFace('joy'); await wait(1.2); lina.pose = 'stand'; }
}
function hitKey(k) { k.classList.add('hit'); sfx('key'); setTimeout(() => k.classList.remove('hit'), 160); }
async function singSong(tk) {
  lina.face(.2); lina.props.mic.visible = true; lina.pose = 'mic'; lina.setFace('sing'); lina.bob = 1; lina.look = { x: -.15, y: 0 };
  const d = sing() || 6; const end = performance.now() + d * 1000;
  while (alive(tk) && performance.now() < end) { floatFx(['♪', '♫'], lina, 1, '#B47CFF'); await wait(.55); }
  if (!alive(tk)) return; lina.bob = 0; lina.setFace('joy'); lina.pose = 'cheer'; await wait(.9); if (alive(tk)) { lina.pose = 'mic'; lina.setFace('content'); }
}
async function watchStep(i, tk) {
  hushAll(); const w = sec('watch'), cols = [...w.querySelectorAll('.wcol')]; w.classList.add('focus'); cols.forEach((c, j) => c.classList.toggle('lit', j === i));
  const b = box(cols[i]); lina.pose = 'stand'; await lina.walkTo(wx(b.cx - 190), 9); if (!alive(tk)) return; lina.face(.35);
  if (i === 0) { lina.pose = 'talk'; lina.setWatch('#B47CFF'); sfx('beep'); lina.setFace('happy'); await say(lina, 'Helped a lost kid find his mum.', { hold: 2 }); }
  if (i === 1) { lina.pose = 'watch'; lina.setFace('worried'); lina.press = 1; sfx('beep'); await wait(.25); lina.press = 1; sfx('beep'); lina.setWatch('#FFB020'); await wait(.3); say(lina, 'Backup, please!', { hold: 2 }); }
  if (i === 2) { lina.pose = 'watch'; lina.setFace('fury'); lina.press = 1; await wait(.9); if (!alive(tk)) return; lina.setWatch('#FF4D5A'); sfx('alarm'); lina.shake = 1; say(lina, 'ALARM!', { kind: 'yell', hold: 1.6 }); await wait(1.4); lina.shake = 0; }
}
function cmpX(ex, side) { const e = sec('compare').querySelectorAll('.cmpex')[ex]; return box(e.querySelector('.' + side)).cx; }
async function cmpThey(i, tk) {
  hushAll(); const exs = [...sec('compare').querySelectorAll('.cmpex')];
  exs.forEach((e, j) => { e.classList.toggle('on', j === i); e.classList.remove('we-on'); });
  lina.setWatch('#3DDC97'); lina.pose = 'stand'; lina.setFace('happy');
  await lina.walkTo(wx(cmpX(i, 'they')), 10); if (!alive(tk)) return;
  lina.face(0); lina.setFace(i === 2 ? 'sad' : 'worried'); lina.look = { x: -.3, y: 0 };
  if (i === 1) { lina.pose = 'think'; }
}
async function cmpWe(i, tk) {
  hushAll(); const exs = [...sec('compare').querySelectorAll('.cmpex')];
  lina.pose = 'stand'; lina.setFace('happy'); exs[i].classList.add('we-on');
  await lina.walkTo(wx(cmpX(i, 'we')), 9); if (!alive(tk)) return; lina.face(0);
  if (i === 0) { lina.pose = 'talk'; lina.setWatch('#B47CFF'); sfx('beep'); await say(lina, 'Logged on the spot!', { hold: 1.8 }); lina.pose = 'stand'; }
  if (i === 1) { lina.pose = 'watch'; lina.press = 1; sfx('beep'); await wait(.25); lina.press = 1; sfx('beep'); lina.setWatch('#FFB020'); await say(lina, 'They can see me!', { hold: 1.8 }); }
  if (i === 2) { lina.setFace('joy'); lina.pose = 'cheer'; await lina.jump(); floatFx(['♥', '★', '♥', '✓'], lina, 6, '#FF6B8A'); await say(lina, 'Every little thing counts!', { hold: 3 }); }
}
function whoBox(i) { return box(sec('value').querySelectorAll('.who')[i]); }
async function jumpBox(i, tk) {
  const b = whoBox(i); lina.pose = 'stand'; lina.setFace('joy'); sfx('hop');
  await lina.hopTo(wx(b.cx, b.y), fy(b.y), .7, 1.6); if (!alive(tk)) return;
  ground = fy(b.y); lina.face(0); lina.pose = 'cheer'; floatFx(['★'], lina, 2, ['#3DDC97', '#FFB020', '#5AAEFF'][i]); await wait(.7); if (alive(tk)) lina.pose = 'stand';
}
async function surround(tk) {
  // the gang closes in around the lone guard
  const px = [1080, 1230, 1650, 1790], pz = [-.4, -2.2, -2.2, -.4];
  gang.forEach((g, i) => { g.root.visible = true; g.root.scale.setScalar(S); g.setFace('angry'); g.pose = 'hip';
    g.place(wx(i < 2 ? -200 : 2120), fy(FLOOR), pz[i], i < 2 ? Math.PI / 2 : -Math.PI / 2); });
  await wait(.6); if (!alive(tk)) return;
  gang.forEach((g, i) => { g.props.knife.visible = i % 2 === 0; g.props.bat.visible = i % 2 === 1; });
  await Promise.all(gang.map((g, i) => wait(i * .25).then(() => alive(tk) && g.walkTo(wx(px[i]), 7, pz[i]))));
  if (!alive(tk)) return;
  const faceLina = () => gang.forEach(g => { const d = lina.root.position.clone().sub(g.root.position); g.yawT = Math.atan2(d.x, d.z); g.look = { x: .05, y: 0 }; });
  faceLina(); gang.forEach(g => { g.pose = 'threat'; g.setFace('angry'); });
  lina.shake = 1.2; lina.setFace('worried');
  const lines = [[0, 'Hey loser!'], [3, 'Party’s over, nerd!'], [1, 'Nowhere to run!'], [2, 'Hand it over!']];
  let k = 0;
  while (alive(tk)) {
    faceLina();
    const [gi, txt] = lines[k % lines.length]; const g = gang[gi];
    g.shake = 1.5; g.jump(); say(g, txt, { kind: 'dark', mood: 'yell', hold: 1.3 });
    await wait(1.0); g.shake = 0; await wait(1.2 + Math.random() * .6); k++;
  }
}
async function munch(tk) {
  // eat popcorn while the film runs
  while (alive(tk)) {
    await wait(1.6 + Math.random() * 1.4); if (!alive(tk)) break;
    lina.pose = 'eat'; await wait(.45); if (!alive(tk)) break;
    lina.bob = .5; await wait(.5); lina.bob = 0; lina.pose = 'floor';
  }
}
function firework(x, y, col) {
  const cols = col ? [col] : ['#FFB020', '#FF6B8A', '#5AAEFF', '#3DDC97', '#B47CFF', '#FFFFFF'];
  const c = cols[(Math.random() * cols.length) | 0];
  const rk = document.createElement('div'); rk.className = 'spark'; rk.style.left = x + 'px'; rk.style.top = '1080px'; rk.style.background = c; fx.appendChild(rk);
  sfx('whistle');
  rk.animate([{ transform: 'translate(0,0)' }, { transform: `translate(0,${y - 1080}px)` }], { duration: 650, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' });
  setTimeout(() => {
    rk.remove(); sfx('boom');
    for (let k = 0; k < 56; k++) {
      const a = k / 56 * Math.PI * 2 + Math.random() * .15, r = 260 + Math.random() * 180;
      const sp = document.createElement('div'); sp.className = 'spark big'; sp.style.left = x + 'px'; sp.style.top = y + 'px'; sp.style.background = c; sp.style.boxShadow = `0 0 12px ${c}`;
      fx.appendChild(sp);
      sp.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * r}px,${Math.sin(a) * r + 90}px) scale(.4)`, opacity: 0 }],
        { duration: 1700 + Math.random() * 500, easing: 'cubic-bezier(.15,.7,.35,1)', fill: 'forwards' });
      setTimeout(() => sp.remove(), 2300);
    }
  }, 650);
}
async function finale(tk) {
  hushAll();
  { lina.pose = 'stand'; sfx('hop');                                 // jump down from the 0, landing on the left
    const p0 = lina.root.position.clone(), s0 = lina.root.scale.x, x1 = wx(470), y1 = fy(FLOOR);
    await tween(.7, u => { const e = ease(u); lina.root.position.x = p0.x + (x1 - p0.x) * e;
      lina.root.position.y = p0.y + (y1 - p0.y) * e + Math.sin(u * Math.PI) * 1.2; lina.root.scale.setScalar(s0 + (S - s0) * e); });
    ground = y1; sfx('thud'); }
  if (!alive(tk)) return;
  sec('report').classList.add('lift');                               // curtain: the slide content flies up
  lina.face(-.3); lina.setFace('happy'); lina.look = { x: -.3, y: 0 };
  await wait(1.2); if (!alive(tk)) return;
  const F = FLOOR, BZ = -2.6;                                        // front row on the floor, back row further back
  const front = { lina: 700, f0: 910, f1: 1120, f2: 1330, markus: 1540 };
  const backX = [500, 805, 1015, 1225, 1435], backCast = [gang[0], gang[1], drunk, gang[2], gang[3]];
  friends.forEach((f, i) => { f.root.visible = true; f.root.scale.setScalar(S); f.place(wx(2080 + i * 200, F), fy(F), 0, -Math.PI / 2); f.setFace('joy'); f.pose = 'stand'; });
  friends.forEach((f, i) => wait(i * .25).then(() => alive(tk) && f.walkTo(wx(front['f' + i], F), 12)));
  await wait(.35); if (!alive(tk)) return;
  say(friends[0], 'LINA!', { kind: 'yell', hold: 1.0 }); await wait(.3); say(friends[2], 'Linaaa!', { kind: 'yell', hold: 1.0 });
  lina.setFace('joy'); lina.pose = 'cheer'; await wait(.35); if (!alive(tk)) return;
  lina.pose = 'stand'; await lina.walkTo(wx(front.lina, F), 12); if (!alive(tk)) return;
  const guards = [lina, ...friends];
  guards.forEach(g => { g.face(0); g.pose = 'hug'; g.setFace('joy'); g.bob = .6; });
  sfx('pop'); floatFx(['♥', '♥', '♥'], lina, 6, '#FF6B8A');
  say(lina, 'Yaaay!', { kind: 'yell', hold: 1.0 });
  // the rest of the cast joins: the gang and the drunk man from the left, Markus from the right
  backCast.forEach((g, i) => { g.root.visible = true; g.root.scale.setScalar(S); g.props.bottle.visible = g === drunk; g.sway = g === drunk ? 1 : 0;
    g.setFace(g === drunk ? 'drunk' : 'happy'); g.pose = 'stand'; g.place(wx(-180 - i * 170, F), fy(F), BZ, Math.PI / 2); });
  markus.root.visible = true; markus.root.scale.setScalar(S); markus.setFace('joy'); markus.pose = 'stand'; markus.place(wx(2100, F), fy(F), 0, -Math.PI / 2);
  backCast.forEach((g, i) => wait(i * .2).then(() => alive(tk) && g.walkTo(wx(backX[i], F), g === drunk ? 5 : 9, BZ)));
  markus.walkTo(wx(front.markus, F), 9);
  await wait(.8); if (!alive(tk)) return;
  say(markus, 'What’s my favorite book again?', { hold: 2.0 });
  await wait(1.8); if (!alive(tk)) return;
  say(drunk, 'Party!', { kind: 'dark', hold: 1.0 });
  await wait(1.0); if (!alive(tk)) return;
  const all = [...guards, markus, ...backCast];
  all.forEach(g => { g.face(0); g.bob = .5; g.setFace(g === drunk ? 'drunk' : 'joy'); if (!guards.includes(g)) g.pose = 'cheer'; });
  for (let k = 0; k < 3 && alive(tk); k++) {                         // everyone jumps and screams together
    all.forEach((g, i) => setTimeout(() => { if (!guards.includes(g) || k > 0) g.pose = 'cheer'; g.jump(); }, i * 60));
    sfx('hop'); floatFx(['★', '♥'], all[(k * 3) % all.length], 2, '#FFB020');
    if (k === 0) say(friends[1], 'Wooo!', { kind: 'yell', hold: .9 });
    if (k === 1) say(gang[1], 'Yeah!', { hold: .9 });
    await wait(.75);
  }
  if (!alive(tk)) return;
  hushAll(); all.forEach(g => { g.bob = 0; g.pose = 'stand'; g.face(0); g.setFace(g === drunk ? 'drunk' : 'happy'); g.look = { x: 0, y: 0 }; });
  await wait(.6); if (!alive(tk)) return;
  sec('report').classList.add('thanks-on');                         // "Thank you for watching!"
  all.forEach((g, i) => setTimeout(() => { g.pose = 'bow'; g.setFace('content'); }, i * 90));
  sfx('pop');
  firework(420, 260); setTimeout(() => firework(1500, 220), 450);
  await wait(1.6); if (!alive(tk)) return;
  all.forEach(g => { g.pose = 'wave'; g.wave = true; g.setFace(g === drunk ? 'drunk' : 'joy'); });
  say(lina, 'Thank you for watching!', { hold: 3 });
  while (alive(tk)) {                                                 // fireworks keep going until you leave the slide
    firework(220 + Math.random() * 1480, 130 + Math.random() * 260);
    await wait(.7 + Math.random() * .9);
  }
}

/* =============== navigation =============== */
const ORDER = sections.map(s => s.id);
let cur = 0, token = 0, step = 0, busy = false, ground = 0;
function holdSlide(k) { const s = sections[k], c = s.cloneNode(true); c.classList.add('hold'); s.replaceWith(c); sections[k] = c; prepSlide(c); }
function playSlide(k) { sections[k].classList.remove('hold'); }
function show(k) { sections.forEach((s, j) => { s.classList.toggle('cur', j === k); if (j !== k) s.classList.remove('prev'); }); }
function swapTo(k, from) { const old = sections[from]; old.classList.add('prev'); old.classList.remove('cur'); holdSlide(k); sections[k].classList.add('cur'); setTimeout(() => old.classList.remove('prev'), 320); }
function stopOf(i) { return STOPS[ORDER[i]] || {}; }
function floorOf(i) { const st = stopOf(i); return st.floor ? st.floor() : FLOOR; }
function resetCast(i) {
  hushAll(); clearFx(); canvas.style.opacity = 1;
  lina.shake = 0; lina.sway = 0; lina.bob = 0; lina.wave = false; lina.props.mic.visible = false; lina.setWatch('#3DDC97');
  if (ORDER[i] !== 'inside') drunk.root.visible = false; else { drunk.root.visible = true; drunk.place(wx(1250), fy(FLOOR), 0, -.4); drunk.sway = 1; drunk.setFace('drunk'); }
  if (ORDER[i] !== 'end') friends.forEach(f => f.root.visible = false);
  gang.forEach(g => { g.root.visible = false; g.shake = 0; g.props.knife.visible = g.props.bat.visible = false; }); markus.root.visible = false; chair.visible = false; lina.props.popcorn.visible = false; lina.munch = false;
  sec('watch').classList.remove('focus');
}
async function go(i, opt = {}) {
  if (i >= ORDER.length) { toast('The end – thank you!'); return; }
  if (i < 0) return;
  const tk = ++token, from = cur; cur = i; step = 0; busy = true;
  const st = stopOf(i), fwd = i >= from;
  document.getElementById('live').classList.toggle('on', ORDER[i] === 'join');
  stage.classList.toggle('lightbg', !!st.light2);
  if (opt.instant || Math.abs(i - from) !== 1) {
    resetCast(i); holdSlide(i); show(i); setLights(st.light); view = i;
    const s = st.scale ? st.scale() : S; lina.root.scale.setScalar(s); lina.pose = 'stand'; lina.setFace('happy'); lina.look = { x: 0, y: 0 };
    const fl = floorOf(i); ground = fy(fl);
    lina.place(wx(st.spot ? st.spot() : 960, fl), fy(fl), 0, 0);
    if (st.enter && ['zero', 'report', 'risk', 'gap', 'write'].includes(ORDER[i])) { lina.place(wx(st.spot ? st.spot() - 300 : 0), fy(FLOOR), 0, 0); if (ORDER[i] === 'risk') lina.place(wx(-150, fl), fy(fl)); playSlide(i); await st.enter(tk); busy = false; }
    else { busy = false; playSlide(i); }
    st.arrive?.(tk); return;
  }
  const prev = stopOf(from);
  hushAll(); dizzy(false);
  if (prev.leave) await prev.leave(tk, fwd);
  if (!alive(tk)) return;
  if (lina.pose === 'floor' || lina.pose === 'sit') { lina.look = { x: 0, y: 0 }; lina.pose = 'stand'; await wait(.28); if (!alive(tk)) return; }
  lina.pose = 'stand'; lina.look = { x: 0, y: 0 }; lina.setFace('happy'); lina.shake = 0;
  walkerGo(true);
  if (!opt.door) {
    const exitY = lina.root.position.y; const edge = wx(fwd ? W + 160 : -160);
    walkFrom = { a: lina.root.position.x, b: edge, f0: from, f1: from + (i - from) / 2 };
    await lina.walkTo(edge, 13); if (!alive(tk)) return;
  }
  resetCast(i); swapTo(i, from); setLights(st.light);
  const s = st.scale ? st.scale() : S; lina.root.scale.setScalar(s);
  const fl = floorOf(i); ground = fy(fl);
  const enterX = wx(fwd ? -160 : W + 160, fl);
  if (!opt.door) lina.place(enterX, fy(fl), 0, fwd ? Math.PI / 2 : -Math.PI / 2);
  walkFrom = { a: enterX, b: wx(st.spot ? st.spot() : 960), f0: from + (i - from) / 2, f1: i };
  if (st.enter && fwd) await st.enter(tk); else await lina.walkTo(wx(st.spot ? st.spot() : 960, fl), 13);
  walkFrom = null; walkerGo(false); view = i; busy = false;
  if (!alive(tk)) return;
  playSlide(i);
  st.arrive?.(tk);
}
let walkFrom = null, view = 0;
function next() {
  audio();
  if (busy) return;
  const st = stopOf(cur);
  if (st.steps && step < st.steps.length) { const tk = ++token; st.steps[step++](tk); return; }
  go(cur + 1);
}
function prev() { audio(); if (busy) return; go(cur - 1); }
function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2600); }
addEventListener('keydown', e => {
  if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); next(); }
  else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); prev(); }
  else if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => { }); }
  else if (e.key === 'm' || e.key === 'M') { muted = !muted; toast(muted ? 'Sound off' : 'Sound on'); }
  else if (e.key === 'j' || e.key === 'J') setCount(count + 1);
  else if (e.key === 'v' || e.key === 'V') { VOTES.speak++; renderVotes(); }
  else if (e.key === 'b' || e.key === 'B') { VOTES.write++; renderVotes(); }
  else if (e.key === 'Home') go(0, { instant: true });
});
stage.addEventListener('click', () => next());

/* =============== slide setup =============== */
function prepSlide(s) {
  if (s.id === 'join') { const el = s.querySelector('#qr'); if (el && !el.firstChild) { const qr = qrcode(0, 'M'); qr.addData('https://theyoinkler.github.io/vaktarnatverk-demo/'); qr.make(); el.innerHTML = qr.createSvgTag({ cellSize: 13, margin: 0 }); const svg = el.querySelector('svg'); svg.setAttribute('width', 440); svg.setAttribute('height', 440); } }
  if (s.id === 'write') {
    const rows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
    s.querySelectorAll('.kbrow[data-row]').forEach(r => { if (!r.firstChild) r.innerHTML = [...rows[+r.dataset.row]].map(c => `<div class="key">${c}</div>`).join(''); });
  }
  if (s.id === 'gap') s.querySelectorAll('.pain').forEach(p => p.classList.remove('on'));
  if (s.id === 'results') { s.classList.remove('stats-on'); votesShown = false; s.querySelectorAll('.voteq').forEach(q => q.textContent = '?'); s.querySelectorAll('.votepct').forEach(p => p.textContent = ''); s.querySelectorAll('.votecard').forEach(c => c.classList.remove('lead')); }
  if (s.id === 'compare') s.querySelectorAll('.cmpex').forEach(e => e.classList.remove('on', 'we-on'));
}
sections.forEach(prepSlide);

/* =============== route bar =============== */
const routeSvg = document.getElementById('routesvg'), walker = document.getElementById('walker'), N = ORDER.length;
const RP = [...Array(N)].map((_, k) => [120 + 1680 * k / (N - 1), 26 + Math.sin(k * 1.3) * 5]);
{
  const d = RP.map((p, k) => (k ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  routeSvg.innerHTML = `<path d="${d}" fill="none" stroke="#3a4262" stroke-width="2" stroke-dasharray="2 7" stroke-linecap="round"/><path id="done" d="${d}" fill="none" stroke="#FFB020" stroke-width="3" stroke-linecap="round"/>` +
    RP.map((p, k) => `<circle id="dot${k}" cx="${p[0]}" cy="${p[1]}" r="5" fill="#F3F1EA"/>`).join('');
}
const doneP = document.getElementById('done'), doneL = doneP.getTotalLength();
function updateRoute() {
  let f = view;
  if (walkFrom) { const u = Math.max(0, Math.min(1, (lina.root.position.x - walkFrom.a) / (walkFrom.b - walkFrom.a || 1))); f = walkFrom.f0 + (walkFrom.f1 - walkFrom.f0) * u; }
  f = Math.max(0, Math.min(N - 1, f));
  const k0 = Math.min(N - 2, Math.floor(f)), u = f - k0, a = RP[k0], b = RP[k0 + 1];
  walker.style.left = (a[0] + (b[0] - a[0]) * u) + 'px';
  doneP.style.strokeDasharray = `${doneL * f / (N - 1)} ${doneL}`;
  for (let k = 0; k < N; k++) document.getElementById('dot' + k).setAttribute('fill', k <= f + .01 ? '#FFB020' : '#F3F1EA');
}
function walkerGo(v) { walker.classList.toggle('go', v); }

/* =============== live count =============== */
let count = 0;
function setCount(n) { count = n; document.getElementById('cnt').textContent = n; }
// live votes from the audience's phones (rooms/ROOM/votes: { guardId: 'write' | 'speak' })
const VOTES = { write: 0, speak: 0 }; var votesShown = false;
function renderVotes(animate) {
  const r = sec('results'); if (!r) return;
  const qs = r.querySelectorAll('.voteq'), tot = VOTES.write + VOTES.speak;
  ['write', 'speak'].forEach((m, i) => {
    const q = qs[i]; if (!q) return; const card = q.closest('.votecard');
    let pc = card.querySelector('.votepct'); if (!pc) { pc = document.createElement('p'); pc.className = 'votepct'; card.appendChild(pc); }
    if (!votesShown) { q.textContent = '?'; pc.textContent = ''; card.classList.remove('lead'); return; }
    const to = VOTES[m], from = animate ? 0 : (+q.dataset.v || 0); q.dataset.v = to;
    if (animate) tween(1.0, u => { q.textContent = Math.round(from + (to - from) * ease(u)); }); else q.textContent = to;
    pc.textContent = tot ? `${Math.round(to / tot * 100)}% · ${to === 1 ? '1 vote' : to + ' votes'}` : 'no votes yet';
    card.classList.toggle('lead', tot > 0 && to > VOTES[m === 'write' ? 'speak' : 'write']);
  });
}
try {
  if (window.firebase) {
    firebase.initializeApp({ apiKey: "AIzaSyDAlfcV9EMjcQ_JxynWshGPHRujx5M1n_U", authDomain: "vaktarnatverk-demo.firebaseapp.com", databaseURL: "https://vaktarnatverk-demo-default-rtdb.europe-west1.firebasedatabase.app", projectId: "vaktarnatverk-demo" });
    firebase.database().ref('rooms/' + ROOM + '/joined').on('value', s => setCount(s.numChildren()));
    firebase.database().ref('rooms/' + ROOM + '/votes').on('value', s => {
      const v = s.val() || {}; VOTES.write = 0; VOTES.speak = 0;
      Object.values(v).forEach(x => { if (x === 'write' || x === 'speak') VOTES[x]++; });
      renderVotes();
    });
  }
} catch (e) { console.warn('live connection unavailable', e); }

/* =============== loop =============== */
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), .05);
  everyone.forEach(g => { if (g.root.visible) g.update(dt); });
  const lx = lina.root.position.x;
  key.position.set(lx - 4, ground + 9, 7); key.target.position.set(lx, ground, 0); rim.target.position.set(lx, ground + 1, 0);
  floorPlane.position.set(lx, lina.hop ? Math.min(ground, lina.root.position.y) : ground, 0);
  bubbles.forEach(place);
  if (dizzyEl) { const h = lina.headPx(); dizzyEl.style.left = h.x + 'px'; dizzyEl.style.top = (h.y + 10) + 'px'; }
  updateRoute();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

/* =============== start =============== */
addEventListener('resize', fit); fit();
const qs = new URLSearchParams(location.search);
const startAt = Math.max(0, Math.min(N - 1, (+qs.get('stop') || 1) - 1));
cur = startAt; go(startAt, { instant: true });
frame();
window.__gn = { go, next, lina, ORDER, STOPS, zeroHole, glyph, box };
