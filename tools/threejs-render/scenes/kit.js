// Parts that all scenes share: windows, drawings, text, movement.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const clamp = (x) => Math.min(1, Math.max(0, x));
export const out = (x) => 1 - Math.pow(1 - clamp(x), 3);
export const span = (t, a, b) => out((t - a) / (b - a));
export const noise = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
export const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.4, ...extra });
export function add(p, geometry, material, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); p.add(m); return m; }
export const box = (p, w, h, d, color, x = 0, y = 0, z = 0, r = 0.08, extra) =>
  add(p, new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), mat(color, extra), x, y, z);
export const group = (p) => { const g = new THREE.Group(); p?.add(g); return g; };
export const SANS = '"Avenir Next", system-ui', MONO = 'Menlo, monospace';
export function text(g, s, x, y, size, color, { align = 'left', weight = 600, font = SANS } = {}) {
  g.fillStyle = color; g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y);
}
export function rect(g, x, y, w, h, color, r = 0) { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }
export const dot = (g, x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };

// A flat drawing in 3D. It is drawn again only when the video time changes.
export function panel(p, w, h, draw, x = 0, y = 0, z = 0, px = 140) {
  const c = document.createElement('canvas');
  c.width = Math.round(w * px); c.height = Math.round(h * px);
  const g = c.getContext('2d');
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const mesh = add(p, new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.02 }), x, y, z);
  let last = -1;
  mesh.paint = (t) => {
    const key = Math.round(t * 30);
    if (key === last) return;
    last = key; g.clearRect(0, 0, c.width, c.height); draw(g, c.width, c.height, t); map.needsUpdate = true;
  };
  mesh.paint(0);
  return mesh;
}
// A computer window: a dark slab, a title bar and a drawing.
export function windowPanel(p, w, h, title, body, color = '#17181b') {
  const g = group(p);
  box(g, w, h, 0.22, 0x23252a, 0, 0, -0.13);
  const face = panel(g, w, h, (c, W, H, t) => {
    rect(c, 0, 0, W, H, color, 14); rect(c, 0, 0, W, 64, '#2a2c31', 14);
    ['#ff5f57', '#febc2e', '#28c840'].forEach((k, i) => dot(c, 34 + i * 34, 32, 11, k));
    if (title) text(c, title, W / 2, 33, 26, '#a9abb3', { align: 'center' });
    body(c, W, H, t);
  });
  return Object.assign(g, { paint: face.paint });
}
export const model = (g, update) => ({ group: g, update: (local, length, t = 0) => update(t, local) });


// Move an object through keys: [time, seconds, x, y, z, scale, turn x, turn y, turn z].
// At each time it starts to go to that place. Scale 0 hides it.
export function move(o, t, keys) {
  const at = (k) => Array.from({ length: 7 }, (_, i) => k[i + 2] ?? (i === 3 ? 1 : 0));
  let now = at(keys[0]);
  for (const k of keys.slice(1)) {
    if (t < k[0]) break;
    const x = clamp((t - k[0]) / k[1]), e = x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2;
    now = now.map((v, i) => v + (at(k)[i] - v) * e);
  }
  o.position.set(now[0], now[1], now[2]); o.scale.setScalar(Math.max(0.001, now[3])); o.rotation.set(now[4], now[5], now[6]);
  o.visible = now[3] > 0.01;
}
export const typed = (s, t, start, speed = 22) => s.slice(0, Math.max(0, Math.floor((t - start) * speed)));
