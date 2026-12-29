// The object library for story videos. A script names an object and gives its data. No scene code is needed.
// Each builder gets the data and returns a function that makes the model.
// update(local, length, t): local is seconds since the object came, length is the shot, t is the video time.
// A row can be a text or { text, at }. "at" is a video time. tools/story_voice.py sets it from "on": "<spoken word>".
import * as THREE from 'three';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, out, span, noise, mat, add, box, group, SANS, MONO, text, rect, dot, panel, windowPanel, typed } from './kit.js';

export const objects = {};
const COLORS = { red: '#e8342a', blue: '#2f8fe0', green: '#34b36a', gold: '#f2c14e', orange: '#ee7d32', purple: '#8a6cf0' };
const tone = (name, other = 'blue') => COLORS[name] ?? name ?? COLORS[other];
const GREY = '#9a9ca4', INK = '#101114';

// The camera rig. Each object moves through its spots, and it never holds still between them.
// A spot is { at, x0, x1, y }: at that local time, go to the part from x0 to x1 at height y.
// The zoom makes the part fill the frame. A spot with "zoom" sets it. Times closer than 0.45 s are one move.
const ease = (x) => { const k = clamp(x); return k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2; };
function made(g, update, spots) {
  const outer = group(), rig = group(outer);
  rig.add(g);
  return { group: outer, update(local, length, t) {
    update(local, length, t);
    let x = 0, y = 0, zoom = 0.92, before = 0.1;
    for (const spot of spots?.(local, length, t) ?? [{ at: 0.3, x0: -4.2, x1: 4.2, y: 0, zoom: 1.12 }]) {
      if (spot.at - before < 0.45 && before > 0.1) continue;
      if (local < spot.at - 0.15) break;
      before = spot.at;
      const k = ease((local - spot.at + 0.15) / 0.6), to = spot.zoom ?? Math.min(1.32, Math.max(1, 8.6 / (spot.x1 - spot.x0)));
      x += ((spot.x0 + spot.x1) / 2 - x) * k; y += (spot.y * (spot.y < 0 ? 0.35 : 0.6) - y) * k; zoom += (to - zoom) * k;
    }
    zoom *= 1 + 0.015 * Math.min(local, 5);
    const land = Math.exp(-local * 3.2);
    rig.scale.setScalar(zoom);
    rig.position.set(-x * zoom + 0.16 * Math.sin(local * 1.9), -y * zoom - 0.25 + 0.1 * Math.sin(local * 2.5), 0);
    rig.rotation.set(0.05 * Math.sin(local * 1.7) - 0.45 * land, 0.17 * Math.sin(local * 1.5 + 0.4) + 0.3 * land, 0.022 * Math.sin(local * 1.3) - 0.07 * land);
  } };
}
// How wide a text is, in 3D units.
const wide = (s, size, mono) => (s.length * size * (mono ? 0.6 : 0.56)) / 140;
const words = (row) => (typeof row === 'object' ? row.text : row);

// The time when row i comes. Rows with no "at" spread over the first part of the shot.
const when = (rows, i, local, length, t) => (typeof rows[i] === 'object' && rows[i].at != null ? t - rows[i].at : local - 0.45 - (i * Math.max(0.6, length * 0.65)) / rows.length);

// Make the letters smaller until the text fits.
function fit(c, s, x, y, size, width, color, options = {}) {
  const { weight = 600, font = SANS } = options;
  let use = size;
  for (c.font = `${weight} ${use}px ${font}`; c.measureText(s).width > width && use > 14; c.font = `${weight} ${use}px ${font}`) use -= 2;
  text(c, s, x, y, use, color, options);
}
function wrap(c, s, width, size, weight = 600, font = SANS) {
  c.font = `${weight} ${size}px ${font}`;
  const lines = [''];
  for (const w of s.split(' ')) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${w}` : w;
    if (c.measureText(next).width > width && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = next;
  }
  return lines;
}
// A slab with a drawing on its face.
function slab(p, w, h, draw, { color = '#1d2634', side = 0x1c1d22, r = 22 } = {}) {
  const g = group(p);
  box(g, w, h, 0.26, side, 0, 0, -0.14, 0.12);
  g.paint = panel(g, w, h, (c, W, H, t) => { rect(c, 0, 0, W, H, color, r); draw(c, W, H, t); }).paint;
  return g;
}

// { title, lines: ["> a command", "a result"], accent }. A line that starts with ">" is typed.
objects.terminal = (d) => () => {
  const g = group(), accent = tone(d.accent, 'orange'), size = Math.min(56, 600 / d.lines.length);
  let ages = [];
  const w = windowPanel(g, 8.6, 6, d.title ?? 'terminal', (c, W, H) => {
    d.lines.forEach((row, i) => {
      const s = words(row), age = ages[i] ?? 0, y = 130 + i * size * 1.55, command = s.startsWith('>');
      if (age < 0) return;
      if (command) rect(c, 0, y - size * 0.75, W, size * 1.5, '#2e3036');
      fit(c, command ? typed(s, age, 0, 34) : s, 40, y, size, W - 80, command ? '#fff' : i === d.lines.length - 1 ? accent : '#c9ccd4', { font: MONO, weight: command ? 700 : 500 });
    });
    rect(c, 0, H - 96, W, 3, '#44464d'); text(c, '>', 40, H - 48, 44, accent, { font: MONO }); rect(c, 84, H - 70, 22, 44, '#fff');
  }, INK);
  return made(g, (local, length, t) => { ages = d.lines.map((_, i) => when(d.lines, i, local, length, t)); w.paint(local); },
    (local, length, t) => d.lines.map((row, i) => ({ at: local - when(d.lines, i, local, length, t), x0: -4.3, x1: -3.6 + Math.max(...d.lines.slice(0, i + 1).map((l) => wide(words(l), size, true))), y: 3 - (130 + i * size * 1.55) / 140 })));
};

// { title, url, heading, rows: [...], button }
objects.browser = (d) => () => {
  const g = group(), rows = d.rows ?? [];
  let ages = [];
  box(g, 8.4, 6.6, 0.22, 0xd5d7db, 0, 0, -0.12, 0.1);
  const p = panel(g, 8.4, 6.6, (c, W, H) => {
    rect(c, 0, 0, W, H, '#fbfbfa', 14); rect(c, 0, 0, W, 104, '#dfe2e7', 14);
    ['#ff5f57', '#febc2e', '#28c840'].forEach((k, i) => dot(c, 34 + i * 32, 52, 11, k));
    rect(c, 150, 26, W - 190, 52, '#fff', 26); fit(c, d.url ?? d.title ?? '', 180, 53, 28, W - 260, '#444');
    wrap(c, d.heading ?? '', W - 100, 62, 800).slice(0, 2).forEach((s, i) => text(c, s, 50, 180 + i * 72, 62, '#16181d', { weight: 800 }));
    rows.forEach((row, i) => {
      const k = out((ages[i] ?? 0) / 0.35), y = 330 + i * Math.min(110, 440 / rows.length);
      if (k <= 0) return;
      c.globalAlpha = k; rect(c, 50 + (1 - k) * 80, y - 38, W - 100, 78, '#eef1f6', 14); dot(c, 96 + (1 - k) * 80, y, 14, tone(d.accent));
      fit(c, words(row), 130 + (1 - k) * 80, y + 2, 36, W - 220, '#22252c'); c.globalAlpha = 1;
    });
    if (d.button) { rect(c, 50, H - 122, 330, 78, tone(d.accent), 39); fit(c, d.button, 215, H - 82, 34, 280, '#fff', { align: 'center', weight: 800 }); }
  });
  return made(g, (local, length, t) => { ages = rows.map((_, i) => when(rows, i, local, length, t)); p.paint(local); },
    (local, length, t) => rows.map((row, i) => ({ at: local - when(rows, i, local, length, t), x0: -4.2, x1: Math.min(4.2, Math.max(-3.5 + wide(d.heading ?? '', 62), -2.6 + wide(words(row), 36))), y: 3.3 - (330 + i * Math.min(110, 440 / rows.length)) / 140 })));
};

// { title, lines: [...], marks: [{ line: 3, text: "No check" }] }
objects.code = (d) => () => {
  const g = group(), marks = d.marks ?? [], step = Math.min(92, 700 / d.lines.length), size = Math.min(48, step * 0.72);
  let ages = [], now = 0;
  const w = windowPanel(g, 8.6, 6.4, d.title ?? 'main.ts', (c, W, H) => {
    d.lines.forEach((line, i) => {
      const y = 120 + i * step, n = marks.findIndex((m) => m.line === i + 1), on = n >= 0 && ages[n] > 0;
      if (on) rect(c, 0, y - step / 2, W, step, '#e5484d44');
      text(c, `${i + 1}`, 62, y, size * 0.85, '#5d6069', { align: 'right', font: MONO });
      const color = /^\s*(\/\/|#)/.test(line) ? '#6a9955' : /^\s*(import|export|return|def|class|for|if)\b/.test(line) ? '#c586c0' : /await|const|let/.test(line) ? '#8cc7ff' : '#d4d4d4';
      fit(c, line, 92, y, size, W - 130, color, { font: MONO, weight: 500 });
      if (on) { c.font = `800 ${size}px ${SANS}`; const a = c.measureText(marks[n].text).width; rect(c, W - a - 60, y - step / 2, a + 60, step, '#e5484d', 8); text(c, marks[n].text, W - 30, y, size, '#fff', { align: 'right', weight: 800 }); }
    });
    const scan = (now - 0.5) / 0.9;
    if (marks.length && scan > 0 && scan < 1) rect(c, 0, 80 + scan * (H - 110), W, 7, '#fff');
  }, '#1b1c20');
  return made(g, (local, length, t) => { now = local; ages = marks.map((_, i) => when(marks, i, local, length, t)); w.paint(local); },
    (local, length, t) => marks.map((m, i) => ({ at: local - when(marks, i, local, length, t), x0: -4.3, x1: 4.3, y: 3.2 - (120 + (m.line - 1) * step) / 140, zoom: 1.03 })));
};

// { title, bars: [["Name", 98, "98%"]], max, accent }. The first bar has the accent color.
objects.chart = (d) => () => {
  const g = group(), max = d.max ?? Math.max(...d.bars.map((b) => b[1])), n = d.bars.length, step = 4.7 / n;
  box(g, 8.6, 6.4, 0.25, 0xdcdcdc, 0, 0, -0.14);
  const y = (i) => 1.75 - (i + 0.5) * step + 0.1;
  const sheet = panel(g, 8.6, 6.4, (c, W, H, t) => {
    rect(c, 0, 0, W, H, '#fbfbfa', 10); fit(c, d.title ?? '', W / 2, 76, 58, W - 80, '#111', { align: 'center', weight: 800 });
    d.bars.forEach(([name, value, label], i) => {
      const at = H / 2 - y(i) * 140, k = span(t, 0.5 + i * 0.12, 1.4 + i * 0.12);
      fit(c, name, 330, at, Math.min(42, step * 80), 300, i ? '#333' : tone(d.accent, 'red'), { align: 'right', weight: i ? 600 : 800 });
      if (k > 0.05) text(c, label ?? `${Math.round(value * k)}`, 372 + (value / max) * k * 640, at, Math.min(40, step * 76), '#222', { weight: 800 });
    });
    rect(c, 350, 130, 4, H - 170, '#444');
  });
  const bars = d.bars.map((_, i) => box(g, 1, step * 0.6, 0.42, i ? 0x2b8ad6 : tone(d.accent, 'red'), 0, y(i), 0.16, 0.05));
  return made(g, (local, length) => {
    sheet.paint(local);
    bars.forEach((b, i) => { const k = span(local, 0.5 + i * 0.12, 1.4 + i * 0.12), w = Math.max(0.001, (d.bars[i][1] / max) * k * 640 / 140); b.scale.x = w; b.position.x = -4.3 + 354 / 140 + w / 2; });
    const tilt = span(local, 0.3, 1) - span(local, length - 0.9, length - 0.3);
    g.rotation.set(-0.1 * tilt, 0.42 * tilt, 0.05 * tilt);
  }, (local, length) => [{ at: 0.6, x0: -4.3, x1: 4.3, y: y(0), zoom: 1.08 }, { at: length * 0.55, x0: -4.3, x1: 4.3, y: y(n - 1), zoom: 1.02 }]);
};

// { value: 102, label, prefix, suffix, from, accent, on }
objects.number = (d) => () => {
  const g = group(), digits = Number.isInteger(d.value) ? 0 : 1;
  let shown = 0;
  const p = slab(g, 8, 4.6, (c, W, H) => {
    const s = `${d.prefix ?? ''}${shown.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}${d.suffix ?? ''}`;
    fit(c, s, W / 2, H * 0.42, 330, W - 90, tone(d.accent, 'gold'), { align: 'center', weight: 800 });
    wrap(c, d.label ?? '', W - 120, 58, 700).slice(0, 2).forEach((line, i) => text(c, line, W / 2, H * 0.77 + i * 66, 58, '#e6e8ee', { align: 'center', weight: 700 }));
  }, { color: '#17191f' });
  return made(g, (local, length, t) => {
    const from = d.from ?? 0, end = d.at != null ? d.at - t + local : Math.min(1.9, length * 0.7), k = clamp((local - 0.35) / Math.max(0.2, end - 0.35));
    // With a cue, the count gets to its value at the spoken word.
    shown = from + (d.value - from) * (d.at != null ? k : out(k)); if (d.at == null && local > length * 0.72) shown = d.value;
    p.paint(local); g.rotation.y = 0.3 * Math.cos(local * 1.4); g.scale.setScalar(1 + 0.05 * Math.exp(-Math.max(0, local - 1.6) * 4) * (local > 1.6 ? 1 : 0));
  });
};

// { items: ["First", { text, note }], accent }. A ranked list. The first card climbs to the top.
objects.cards = (d) => () => {
  const g = group(), n = d.items.length, h = Math.min(1.5, 6.6 / n - 0.16);
  const rows = d.items.map((item, i) => slab(g, 8.4, h, (c, W, H) => {
    const note = item.note;
    if (!i) { c.strokeStyle = tone(d.accent, 'red'); c.lineWidth = 8; c.beginPath(); c.roundRect(6, 6, W - 12, H - 12, 18); c.stroke(); }
    text(c, `${i + 1}`, 80, H / 2 + 2, H * 0.52, i ? GREY : tone(d.accent, 'red'), { align: 'center', weight: 800 });
    fit(c, words(item), 160, H * (note ? 0.36 : 0.52), H * 0.32, W - 210, '#fff', { weight: 800 });
    if (note) fit(c, note, 160, H * 0.72, H * 0.2, W - 210, '#aeb4c2');
  }, { color: i ? '#1a1f29' : '#222c3d' }));
  return made(g, (local, length, t) => rows.forEach((r, i) => {
    const k = out(when(d.items, i, local, length, t) / 0.45), y = ((n - 1) / 2 - i) * (h + 0.16);
    r.paint(0); r.visible = k > 0; r.position.set((1 - k) * (i % 2 ? 6 : -6), y, i ? 0 : 0.35); r.rotation.y = (1 - k) * (i % 2 ? -1 : 1);
  }), (local, length, t) => d.items.map((row, i) => ({ at: local - when(d.items, i, local, length, t), x0: -4.2, x1: Math.min(4.2, -2.4 + Math.max(wide(words(row), h * 45), wide(row.note ?? '', h * 28))), y: ((n - 1) / 2 - i) * (h + 0.16) })));
};

// { title, items: [...], accent }. Each box gets its tick when its row comes.
objects.checklist = (d) => () => {
  const g = group(), step = Math.min(200, 620 / d.items.length);
  let ages = [];
  box(g, 7.6, 6.4, 0.22, 0xd8d8d4, 0, 0, -0.12, 0.1);
  const p = panel(g, 7.6, 6.4, (c, W, H) => {
    rect(c, 0, 0, W, H, '#f8f7f3', 16); rect(c, 0, 0, W, 22, tone(d.accent, 'green'), 8); fit(c, d.title ?? '', 56, 102, 66, W - 110, '#16181d', { weight: 800 });
    d.items.forEach((row, i) => {
      const y = 230 + i * step, k = out((ages[i] ?? 0) / 0.3);
      c.strokeStyle = '#8b8f99'; c.lineWidth = 5; c.beginPath(); c.roundRect(58, y - 30, 60, 60, 12); c.stroke();
      if (k > 0) { c.globalAlpha = k; rect(c, 58, y - 30, 60, 60, tone(d.accent, 'green'), 12); c.globalAlpha = 1; c.strokeStyle = '#fff'; c.lineWidth = 9; c.lineCap = 'round'; c.beginPath(); c.moveTo(72, y); c.lineTo(84, y + 14); c.lineTo(84 + 22 * k, y + 14 - 28 * k); c.stroke(); }
      fit(c, words(row), 156, y + 2, 50, W - 200, k > 0 ? '#16181d' : '#a5a8b0', { weight: 700 });
    });
  });
  return made(g, (local, length, t) => { ages = d.items.map((_, i) => when(d.items, i, local, length, t)); p.paint(local); g.rotation.z = -0.03; },
    (local, length, t) => d.items.map((row, i) => ({ at: local - when(d.items, i, local, length, t), x0: -3.8, x1: Math.min(3.8, -2.2 + wide(words(row), 50)), y: 3.2 - (230 + i * step) / 140 })));
};

// { center: "Boss agent", nodes: ["Scout", ...], accent }. Lines grow from the center.
objects.map = (d) => () => {
  const g = group(), palette = ['green', 'blue', 'gold', 'purple', 'orange', 'red'], n = d.nodes.length;
  const ball = (name, color, r) => {
    const b = group(g);
    add(b, new THREE.SphereGeometry(r, 40, 28), mat(color, { roughness: 0.25, metalness: 0.15 }));
    b.tag = panel(b, 2.9, 0.56, (c, W, H) => { rect(c, 0, 0, W, H, '#1d1f25', H / 2); fit(c, name, W / 2, H / 2 + 2, H * 0.6, W - 40, '#fff', { align: 'center', weight: 800 }); }, 0, -r - 0.42, 0.2);
    return b;
  };
  const middle = ball(d.center, tone(d.accent, 'red'), 1);
  const spots = d.nodes.map((_, i) => { const a = Math.PI / 2 - (i / n) * Math.PI * 2; return [Math.cos(a) * 2.95, Math.sin(a) * 2.75, noise(i + 3) * 0.8 - 0.4]; });
  const nodes = d.nodes.map((row, i) => ball(words(row), COLORS[palette[i % 6]], 0.55));
  const lines = d.nodes.map((_, i) => add(g, new THREE.CylinderGeometry(0.05, 0.05, 1, 10), mat(0xc9ccd6)));
  const pulses = d.nodes.map(() => add(g, new THREE.SphereGeometry(0.14, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff })));
  const up = new THREE.Vector3(0, 1, 0);
  return made(g, (local, length, t) => {
    middle.scale.setScalar(1 + 0.04 * Math.sin(local * 5));
    nodes.forEach((b, i) => {
      const age = when(d.nodes, i, local, length, t), k = out(age / 0.4), to = new THREE.Vector3(...spots[i]);
      b.visible = lines[i].visible = k > 0.01; b.position.copy(to); b.scale.setScalar(Math.max(0.001, k));
      const reach = to.clone().multiplyScalar(Math.max(0.001, k));
      lines[i].position.copy(reach).multiplyScalar(0.5); lines[i].scale.y = reach.length(); lines[i].quaternion.setFromUnitVectors(up, reach.clone().normalize());
      const u = (age * 0.8 + i * 0.3) % 1; pulses[i].visible = age > 0.4; pulses[i].position.copy(to).multiplyScalar(0.3 + 0.5 * u); pulses[i].position.z += 0.1;
    });
    g.position.y = 0.2;
  }, (local, length, t) => [...d.nodes.map((_, i) => ({ at: local - when(d.nodes, i, local, length, t), x0: spots[i][0] * 0.2 - 4, x1: spots[i][0] * 0.2 + 4, y: spots[i][1] * 0.3, zoom: i === n - 1 ? 0.92 : 1.04 }))]);
};

// { total: 104, done: 102, label, accent }. Squares fly in and fill the block.
objects.grid = (d) => () => {
  const g = group(), total = Math.min(400, d.total), wide = Math.ceil(Math.sqrt(total * 1.15)), high = Math.ceil(total / wide), s = Math.min(6 / wide, 4.6 / high);
  const mesh = new THREE.InstancedMesh(new RoundedBoxGeometry(s * 0.88, s * 0.88, 0.24, 2, 0.05), mat(0xffffff, { roughness: 0.3 }), total);
  g.add(mesh);
  const lit = new THREE.Color(tone(d.accent, 'red')), dark = new THREE.Color(0x2b2c33), o = new THREE.Object3D();
  let count = 0;
  const head = panel(g, 8, 1.5, (c, W, H) => { fit(c, `${Math.round(count)} / ${d.total}`, W / 2, H * 0.36, 112, W, '#fff', { align: 'center', weight: 800 }); fit(c, d.label ?? '', W / 2, H * 0.83, 46, W - 40, '#c8c9cf', { align: 'center' }); }, 0, 2.9, 0);
  return made(g, (local, length) => {
    const k = span(local, 0.4, Math.min(2.4, length * 0.75)), front = k * (d.done + 12); count = Math.min(d.done, d.done * k);
    head.paint(local);
    for (let i = 0; i < total; i++) {
      const e = i < d.done ? out((front - i) / 12) : 0, away = e > 0 ? 1 - e : 0;
      o.position.set((i % wide - (wide - 1) / 2) * s + away * 3.5, ((high - 1) / 2 - Math.floor(i / wide)) * s - 0.6 + away * 1.6, (e > 0 ? 0 : -0.1) + away * 1.5);
      o.rotation.set(0, 0, away * 2); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, e > 0 ? lit : dark);
    }
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
  }, (local, length) => [{ at: 0.35, x0: -3, x1: 2, y: 1.6, zoom: 1.4 }, { at: length * 0.55, x0: -4, x1: 4, y: 0.2, zoom: 1.08 }]);
};

// { left: { name, value, label }, right: { ... }, accent }. Two columns grow. The left one has the accent color. A side can have its own accent, and "on".
objects.versus = (d) => () => {
  const g = group(), max = Math.max(d.left.value, d.right.value), sides = [d.left, d.right];
  box(g, 7.6, 0.2, 2, 0x2a2c33, 0, -2.75, 0);
  const parts = sides.map((s, i) => {
    const x = i ? 1.9 : -1.9;
    return { s, x, column: box(g, 2.2, 1, 1.1, s.accent || !i ? tone(s.accent ?? d.accent, 'red') : 0x5b6273, x, 0, 0, 0.1),
      name: panel(g, 3.6, 0.7, (c, W, H) => fit(c, s.name, W / 2, H / 2, 62, W - 10, i ? '#c5c9d4' : '#fff', { align: 'center', weight: 800 }), x, -3.3, 0.4) };
  });
  const tops = parts.map(({ s, x }) => { let v = 0; const p = panel(g, 3.6, 1, (c, W, H) => fit(c, v < 1 && s.label ? s.label.replace(/[\d.,]+/, (m) => (parseFloat(m.replace(/,/g, '')) * v).toFixed(/\./.test(m) ? 1 : 0)) : s.label ?? `${Math.round(s.value * v)}`, W / 2, H / 2, 112, W - 10, '#fff', { align: 'center', weight: 800 }), x, 0, 0.6); return { p, set: (k) => { v = k; } }; });
  return made(g, (local, length, t) => parts.forEach(({ s, x, column, name }, i) => {
    const k = s.at != null ? span(t, s.at, s.at + 0.8) : span(local, 0.4 + i * 0.3, 1.5 + i * 0.3), h = Math.max(0.05, (s.value / max) * 4.5 * k);
    column.scale.y = h; column.position.y = -2.65 + h / 2; name.paint(0); tops[i].p.visible = k > 0; tops[i].set(k > 0.995 ? 1 : k); tops[i].p.paint(local); tops[i].p.position.set(x, -2.65 + h + 0.55, 0.6);
  }), (local, length, t) => sides.map((s, i) => ({ at: s.at != null ? s.at - t + local : 0.4 + i * 0.6, x0: i ? -3.6 : -4.4, x1: i ? 4.4 : 3.6, y: 0, zoom: i ? 1.04 : 1.14 })));
};

// { title, messages: [{ from: "me", text }, { from: "them", text }], accent }. A phone with a chat.
objects.chat = (d) => () => {
  const g = group();
  let ages = [];
  box(g, 5.2, 7.4, 0.42, 0x0b0c0e, 0, 0, -0.22, 0.2, { metalness: 0.6, roughness: 0.3 });
  const p = panel(g, 4.9, 7.1, (c, W, H) => {
    rect(c, 0, 0, W, H, '#f2f3f6', 44); rect(c, 0, 0, W, 108, '#fff', 44); rect(c, W / 2 - 80, 16, 160, 26, '#0b0c0e', 13); fit(c, d.title ?? 'Chat', W / 2, 76, 36, W - 60, '#16181d', { align: 'center', weight: 800 });
    let y = 140;
    d.messages.forEach((m, i) => {
      const lines = wrap(c, m.text, W * 0.7, 44), h = lines.length * 56 + 38, k = out((ages[i] ?? 0) / 0.3), mine = m.from === 'me';
      c.font = `600 44px ${SANS}`;
      const w = Math.max(...lines.map((s) => c.measureText(s).width)) + 48, x = mine ? W - w - 26 : 26;
      if (k > 0) { c.globalAlpha = k; rect(c, x, y + (1 - k) * 40, w, h, mine ? tone(d.accent) : '#fff', 28); lines.forEach((s, n) => text(c, s, x + 24, y + 47 + n * 56 + (1 - k) * 40, 44, mine ? '#fff' : '#16181d')); c.globalAlpha = 1; }
      y += h + 20;
    });
  });
  return made(g, (local, length, t) => { ages = d.messages.map((_, i) => when(d.messages, i, local, length, t)); p.paint(local); g.rotation.set(0.04, 0.2 * Math.sin(local * 1.3 + 0.6), -0.03); },
    (local, length, t) => d.messages.map((m, i) => ({ at: local - when(d.messages, i, local, length, t), x0: -3, x1: 3, y: 1.2 - i * 0.7, zoom: 1.2 })));
};

// { text, source }. A quote. The source is required.
objects.quote = (d) => () => {
  const g = group();
  const p = slab(g, 8.4, 5, (c, W, H, t) => {
    text(c, '“', 50, 130, 220, tone(d.accent, 'gold'), { font: 'Georgia, serif', weight: 800 });
    const size = d.text.length > 90 ? 54 : d.text.length > 40 ? 72 : 104, lines = wrap(c, d.text, W - 130, size, 700);
    let left = Math.floor((t - 0.4) * 60);
    lines.forEach((s, i) => { text(c, s.slice(0, Math.max(0, left)), 64, 210 + i * size * 1.28, size, '#fff', { weight: 700 }); left -= s.length; });
    fit(c, d.source, 64, H - 62, 38, W - 130, '#aeb4c2');
  }, { color: '#1a1c22' });
  return made(g, (local) => { p.paint(local); }, (local, length) => [{ at: 0.4, x0: -4.2, x1: 3, y: 0.7, zoom: 1.2 }, { at: length * 0.6, x0: -4.2, x1: 4.2, y: -0.2, zoom: 1.08 }]);
};

// { text: "OPEN SOURCE", accent }. Thick 3D letters, one line for each word. Letters, digits and . , ! ? ' - only.
objects.word = (d) => (font) => {
  const g = group(), parts = d.text.split(' ');
  const rows = parts.map((s, i) => {
    const geometry = new TextGeometry(s, { font, size: 1.5, depth: 0.55, curveSegments: 6, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.05, bevelSegments: 2 });
    geometry.center(); geometry.computeBoundingBox();
    const m = add(g, geometry, mat(i % 2 ? 0xf2f2f4 : tone(d.accent, 'red'), { roughness: 0.25, metalness: 0.3 }));
    m.userData = { size: Math.min(1.25, 8.2 / (geometry.boundingBox.max.x * 2)) };
    return m;
  });
  const total = rows.reduce((a, r) => a + r.userData.size * 1.95, 0);
  let y = total / 2;
  rows.forEach((r) => { r.userData.y = y - r.userData.size * 0.98; y -= r.userData.size * 1.95; });
  return made(g, (local) => rows.forEach((r, i) => { const k = span(local, 0.1 + i * 0.14, 0.7 + i * 0.14); r.scale.setScalar(r.userData.size * (0.7 + 0.3 * k)); r.position.y = r.userData.y; r.rotation.set((1 - k) * 0.8, 0.34 * Math.sin(local * 1.6 + i * 0.5), 0); }),
    (local, length) => [{ at: 0.35, x0: -4.2, x1: 4.2, y: 0.5, zoom: 1.14 }, { at: length * 0.5, x0: -4.2, x1: 4.2, y: -0.3, zoom: 1.04 }]);
};
