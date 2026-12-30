// 3D objects of the board layout. board.html loads this file only when a script uses one of them.
// The picture has a transparent back, so the board and its dots stay visible.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { objects, clamp, ease, soft, noise } from './board.js';

const W = 1080, H = 1175;
const GREEN = 0x00ff66, BLUE = 0x2f9bff, RED = 0xff4d5c, GOLD = 0xffd34d;
const glide = (x) => { const k = clamp(x); return k * k * k * (k * (k * 6 - 15) + 10); };
const solid = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.15, ...extra });
const light = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });

function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z); m.castShadow = !material.isMeshBasicMaterial; m.receiveShadow = true;
  parent.add(m);
  return m;
}
const block = (p, w, h, d, material, x, y, z, r = 0.08) => mesh(p, new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), material, x, y, z);

// A soft light around a lamp.
function glow(parent, color, size, x, y, z) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = 128;
  const shade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  shade.addColorStop(0, '#fff'); shade.addColorStop(0.25, '#ffffff66'); shade.addColorStop(1, '#fff0');
  g.fillStyle = shade; g.fillRect(0, 0, 128, 128);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false }));
  s.position.set(x, y, z); s.scale.setScalar(size); parent.add(s);
  return s;
}
// A sign with the type of the board.
function sign(words, { ink = '#f3f6fa', back = '#141e2a', edge = '#2b3c4f', size = 120, w = 1024, h = 256 }) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = w; c.height = h;
  g.beginPath(); g.roundRect(8, 8, w - 16, h - 16, 44); g.fillStyle = back; g.fill(); g.lineWidth = 12; g.strokeStyle = edge; g.stroke();
  g.font = `700 ${size}px Grotesk`; g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(words, w / 2, h / 2 + 6);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return map;
}

function stage(el) {
  el.insertAdjacentHTML('beforeend', `<canvas width="${W}" height="${H}" style="position:absolute;left:0;top:0;-webkit-mask:linear-gradient(#0000,#000 9%,#000 88%,#0000)"></canvas><div style="flex:1"></div>`);
  const renderer = new THREE.WebGLRenderer({ canvas: el.querySelector('canvas'), antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, W / H, 0.1, 80);
  scene.fog = new THREE.Fog(0x0d151e, 13, 30);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.4;
  const sun = new THREE.DirectionalLight(0xdfeaff, 2.4);
  sun.position.set(-5, 9, 6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5;
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 11, bottom: -11 });
  scene.add(sun, new THREE.HemisphereLight(0x9fc4ff, 0x0b1117, 0.6));
  return { renderer, scene, camera };
}

// A road, a tollbooth and a goal behind it. you, gate, pass: {text, on}. The arm opens at "pass".
objects.tollbooth = (el, d, start) => {
  const { renderer, scene, camera } = stage(el);
  const you = d.you.at ?? start + 0.3, gate = d.gate.at ?? you + 2, pass = d.pass.at ?? gate + 2;

  // The road.
  const road = mesh(scene, new THREE.PlaneGeometry(4.4, 44), solid(0x16212e, { roughness: 0.55 }), 0, 0, -8);
  road.rotation.x = -Math.PI / 2;
  for (const x of [-2.2, 2.2]) mesh(scene, new THREE.BoxGeometry(0.07, 0.07, 44), light(x < 0 ? GREEN : BLUE), x, 0.03, -8);
  for (let i = 0; i < 22; i++) if (i !== 11) mesh(scene, new THREE.BoxGeometry(0.1, 0.02, 0.9), light(0x5c6b7f), 0, 0.02, 11 - i * 2 + 0.5);

  // The person.
  const person = new THREE.Group();
  scene.add(person);
  mesh(person, new THREE.CapsuleGeometry(0.44, 0.75, 12, 32), solid(BLUE, { roughness: 0.25 }), 0, 0.88, 0);
  mesh(person, new THREE.SphereGeometry(0.36, 40, 32), solid(0xf3f6fa, { roughness: 0.25 }), 0, 1.88, 0);
  const name = new THREE.Sprite(new THREE.SpriteMaterial({ map: sign(d.you.text, { ink: '#04140a', back: '#ffd34d', edge: '#ffd34d', size: 150, w: 512, h: 230 }), transparent: true, toneMapped: false, depthTest: false, fog: false }));
  name.position.y = 2.72; person.add(name);

  // The tollbooth.
  const booth = new THREE.Group();
  scene.add(booth);
  block(booth, 1.7, 0.3, 2, solid(0x2b3c4f), 3.25, 0.15, 0);
  block(booth, 1.4, 2.3, 1.6, solid(0x223246), 3.25, 1.4, 0, 0.12);
  block(booth, 1.44, 0.85, 1.1, light(GOLD), 3.25, 1.75, 0, 0.05);
  block(booth, 0.95, 0.85, 1.64, light(GOLD), 3.25, 1.75, 0, 0.05);
  block(booth, 1.95, 0.22, 2.1, solid(RED), 3.25, 2.65, 0, 0.1);
  glow(booth, GOLD, 3.6, 2.6, 1.8, 0.9);
  for (const x of [-2.6, 2.35]) block(booth, 0.18, 4.5, 0.18, solid(0x3a4e65), x, 2.25, -0.55);
  const board = mesh(booth, new RoundedBoxGeometry(5.3, 1.25, 0.24, 4, 0.1), solid(0x141e2a), -0.12, 4.2, -0.55);
  const face = mesh(board, new THREE.PlaneGeometry(5.1, 1.1), new THREE.MeshBasicMaterial({ map: sign(d.gate.text, { back: '#3a1420', edge: '#ff4d5c', size: 132, w: 1200, h: 259 }), transparent: true, toneMapped: false }), 0, 0, 0.13);
  // The arm turns around its post.
  block(booth, 0.42, 1.25, 0.42, solid(0x3a4e65), 2, 0.62, 0.75);
  const arm = new THREE.Group();
  arm.position.set(2, 1.12, 1); booth.add(arm);
  for (let i = 0; i < 8; i++) mesh(arm, new THREE.BoxGeometry(0.5, 0.2, 0.12), solid(i % 2 ? 0xf3f6fa : RED, { emissive: i % 2 ? 0x222222 : 0x661018 }), -0.25 - i * 0.5, 0, 0);
  const lamp = mesh(booth, new THREE.SphereGeometry(0.17, 24, 16), light(RED), 2, 1.42, 0.75), halo = glow(booth, RED, 1.8, 2, 1.42, 0.95);

  // The goal.
  const goal = new THREE.Group();
  goal.position.z = -9.5; scene.add(goal);
  for (const [w, h, x, y] of [[0.24, 4.2, -1.9, 2.1], [0.24, 4.2, 1.9, 2.1], [4.04, 0.24, 0, 4.2]]) block(goal, w, h, 0.24, light(GREEN), x, y, 0, 0.1);
  const door = mesh(goal, new THREE.PlaneGeometry(3.6, 4.1), new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, fog: false }), 0, 2.05, -0.05);
  door.castShadow = false;
  const shine = glow(goal, GREEN, 11, 0, 2.3, -0.3);
  const prize = mesh(goal, new THREE.PlaneGeometry(3.3, 0.83), new THREE.MeshBasicMaterial({ map: sign(d.pass.text, { ink: '#04140a', back: '#00ff66', edge: '#00ff66', size: 150 }), transparent: true, toneMapped: false, fog: false }), 0, 3.35, 0.1);

  // Small lights in the air.
  const air = Array.from({ length: 46 }, (_, i) => glow(scene, [GREEN, BLUE, GOLD][i % 3], 0.1 + noise(i) * 0.16, 0, 0, 0));

  // Camera: [time, position, target]. It moves on slowly between the words.
  const shots = [
    [start - 1, [-3.0, 2.7, 13.2], [0.35, 1.9, 0]],
    [gate - 0.35, [-2.7, 3.1, 11.6], [0.35, 2.45, 0]],
    [pass - 0.1, [-0.9, 3.3, 10.2], [0.1, 2.3, -5]],
  ].map(([at, p, q]) => ({ at, p: new THREE.Vector3(...p), q: new THREE.Vector3(...q) }));
  const eye = new THREE.Vector3(), aim = new THREE.Vector3();

  return (t) => {
    eye.copy(shots[0].p); aim.copy(shots[0].q);
    for (const s of shots.slice(1)) { const k = glide((t - s.at) / 1.3); eye.lerp(s.p, k); aim.lerp(s.q, k); }
    eye.x += 0.35 * Math.sin(t * 0.7); eye.y += 0.12 * Math.sin(t * 0.9); eye.z -= 0.12 * (t - start);
    camera.position.copy(eye); camera.lookAt(aim);

    // The person comes to the arm, waits, and goes through it.
    const come = clamp((t - start) / Math.max(1, gate - start)), go = Math.max(0, t - pass - 0.15);
    const z = 6.4 - 4 * (1 - (1 - come) ** 1.1) - 6.5 * go * go;
    const speed = (come < 1 ? 1 - come * 0.3 : 0) + clamp(go * 3);
    person.position.set(-0.35 * clamp(1 - go), Math.abs(Math.sin(t * 7)) * 0.13 * clamp(speed), Math.max(-8.6, z));
    person.rotation.set(-0.1 * clamp(speed), 0, 0.05 * Math.sin(t * 7) * clamp(speed));
    const tag = soft((t - you) / 0.45);
    name.scale.set(1.45 * Math.max(0.001, tag), 0.65 * Math.max(0.001, tag), 1); name.visible = t > you; name.material.opacity = 1 - clamp((go - 0.3) / 0.3);

    // The sign drops in on its word. Before that it is dark.
    const told = soft((t - gate) / 0.5);
    face.material.opacity = 0.05 + 0.95 * clamp(told); board.scale.setScalar(1 + 0.12 * Math.sin(Math.PI * clamp((t - gate) / 0.45)));
    const open = soft((t - pass) / 0.65), free = t > pass;
    arm.rotation.z = -1.95 * open + (t > gate && !free ? 0.025 * Math.sin((t - gate) * 24) * Math.exp(-(t - gate) * 4) : 0);
    lamp.material.color.set(free ? GREEN : RED); halo.material.color.set(free ? GREEN : RED);
    halo.scale.setScalar(free ? 2.6 : 1.7 + 0.5 * Math.sin(t * 8));

    // The goal is weak until the arm opens.
    const win = ease((t - pass) / 0.8);
    shine.material.opacity = 0.2 + 0.6 * win; door.material.opacity = 0.1 + 0.35 * win;
    prize.material.opacity = win; prize.scale.setScalar(0.7 + 0.3 * soft((t - pass) / 0.6));
    air.forEach((a, i) => {
      a.position.set((noise(i + 50) - 0.5) * 13, 0.3 + (noise(i + 90) * 6 + t * (0.12 + noise(i) * 0.2)) % 6, 8 - noise(i + 130) * 20);
      a.material.opacity = 0.35 + 0.35 * Math.sin(t * 2 + i);
    });
    renderer.render(scene, camera);
  };
};
