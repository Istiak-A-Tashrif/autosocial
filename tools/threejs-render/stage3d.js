// The 3D object area. Each shot has one model. All motion is a function of time.
// A shot names how it arrives: 'stream' (default), 'shatter', 'flip', 'rise' or 'none'.
import * as THREE from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const W = 1080, N = 26000, SHARDS = 700, BLUR = 16, SHUTTER = 0.8 / 30;
const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };
const noise = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
const along = (p) => p.x + p.y * 0.25; // The sweep goes left to right, with a small tilt.

// Take N points, with their colors, from the visible surfaces of a model.
function sample(group) {
  group.updateMatrixWorld(true);
  const tris = [];
  let total = 0;
  const pixels = new Map();
  group.traverseVisible((o) => {
    if (!o.isMesh || o.material.opacity < 0.5) return;
    const geo = o.geometry, pos = geo.attributes.position, uv = geo.attributes.uv, index = geo.index;
    const count = o.isInstancedMesh ? o.count : 1;
    for (let c = 0; c < count; c++) {
      const m = o.matrixWorld.clone();
      if (o.isInstancedMesh) { const im = new THREE.Matrix4(); o.getMatrixAt(c, im); m.multiply(im); }
      const color = new THREE.Color();
      if (o.isInstancedMesh && o.instanceColor) o.getColorAt(c, color);
      const corners = index ? index.count : pos.count;
      for (let k = 0; k < corners; k += 3) {
        const ids = [0, 1, 2].map((n) => (index ? index.getX(k + n) : k + n));
        const p = ids.map((i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m));
        const area = new THREE.Triangle(...p).getArea();
        if (!area) continue;
        total += area;
        tris.push({ p, uv: uv && o.material.map ? ids.map((i) => new THREE.Vector2().fromBufferAttribute(uv, i)) : null,
          color: o.isInstancedMesh && o.instanceColor ? color.clone() : o.material.color, map: o.material.map, end: total });
      }
    }
  });
  const points = [];
  let t = 0;
  for (let n = 0; n < N; n++) {
    const want = (n + 0.5) / N * total;
    while (tris[t].end < want) t++;
    const tri = tris[t];
    let a = noise(n + 1), b = noise(n + 2);
    if (a + b > 1) { a = 1 - a; b = 1 - b; }
    const at = tri.p[0].clone().addScaledVector(tri.p[1].clone().sub(tri.p[0]), a).addScaledVector(tri.p[2].clone().sub(tri.p[0]), b);
    let color = tri.color;
    if (tri.uv) {
      if (!pixels.has(tri.map)) {
        const image = tri.map.image;
        pixels.set(tri.map, image.getContext('2d').getImageData(0, 0, image.width, image.height));
      }
      const img = pixels.get(tri.map), u = tri.uv[0].clone().multiplyScalar(1 - a - b).addScaledVector(tri.uv[1], a).addScaledVector(tri.uv[2], b);
      const i = (Math.floor(clamp(1 - u.y) * (img.height - 1)) * img.width + Math.floor(clamp(u.x) * (img.width - 1))) * 4;
      color = new THREE.Color().setRGB(img.data[i] / 255, img.data[i + 1] / 255, img.data[i + 2] / 255, THREE.SRGBColorSpace);
    }
    points.push({ at, color, s: along(at) });
  }
  // The same order in both models keeps the pieces in one stream: left goes to left.
  return points.sort((x, y) => x.s - y.s);
}

// Let a sweep front cut a model. side 1 keeps the part ahead of the front, -1 the part behind it.
function cuttable(group, cut) {
  group.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.isMeshBasicMaterial) o.material.toneMapped = false;
    o.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, cut);
      shader.vertexShader = 'varying vec3 vCut;\nuniform mat4 uInverse;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec4 cutAt = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cutAt = instanceMatrix * cutAt;
        #endif
        vCut = (uInverse * modelMatrix * cutAt).xyz;`);
      shader.fragmentShader = 'varying vec3 vCut;\nuniform float uFront;\nuniform float uSide;\n' + shader.fragmentShader
        .replace('void main() {', `void main() {
          float gap = uSide * (vCut.x + vCut.y * 0.25 + 0.12 * sin(vCut.y * 3.0 + vCut.x * 2.0) + 0.1 * sin(vCut.y * 23.0 + vCut.x * 11.0) * sin(vCut.x * 17.0 - vCut.y * 9.0) - uFront);
          if (uSide != 0.0 && gap < 0.0) discard;`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          if (uSide != 0.0) gl_FragColor.rgb += vec3(0.8, 0.45, 0.35) * (1.0 - smoothstep(0.0, 0.1, gap));`);
    };
  });
}

export async function createStage(canvas, shots, { sway = 1, tall = false, idleBlur = 1 } = {}) {
  // tall: use the full 1080x1920 frame. The scale stays the same as in the 820 px area.
  const H = tall ? 1920 : 820, away = tall ? 14 : 8;
  const font = await new Promise((ok, fail) => new FontLoader().load('./film/font.json', ok, undefined, fail));
  // Draw in a hidden canvas. The visible canvas gets the average of several instants: motion blur.
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(W, H);
  renderer.setClearColor(0x101011);
  renderer.toneMapping = tall ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  canvas.width = W; canvas.height = H;
  const screen = canvas.getContext('2d');
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const camera = new THREE.PerspectiveCamera(2 * Math.atan(Math.tan(Math.PI / 12) * H / 820) * 180 / Math.PI, W / H, 0.1, 100);
  camera.position.set(0, tall ? -0.27 : 0, 14);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x303044, 0.8));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(4, 6, 8);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x8fb4ff, 1.6);
  rim.position.set(-6, 2, -4);
  scene.add(rim);
  const turn = new THREE.Group();
  scene.add(turn);

  // The time window of each change. A short shot gets a short change.
  const changes = shots.map((s, i) => {
    const kind = i ? s.kind ?? 'stream' : 'none';
    if (kind === 'none') return { kind, from: s.start, to: s.start };
    const w = Math.min({ stream: 1.15, shatter: tall ? 1.7 : 0.9, flip: 0.6, rise: 0.7 }[kind], 0.8 * Math.min(s.end - s.start, kind === 'shatter' && tall ? Infinity : shots[i - 1].end - shots[i - 1].start));
    const from = s.start - w * (kind === 'shatter' ? 0.3 : 0.55);
    return { kind, from, to: from + w };
  });

  const models = shots.map((s, i) => {
    const model = s.build(font);
    const length = s.end - s.start, born = changes[i].from;
    const enter = changes[i].to - born, leave = (changes[i + 1]?.from ?? s.end) - born;
    const cut = { uFront: { value: 0 }, uSide: { value: 0 }, uInverse: { value: new THREE.Matrix4() } };
    model.update(enter, length, born + enter);
    const first = changes[i].kind === 'stream' ? sample(model.group) : null;
    model.update(Math.max(enter, leave), length, born + Math.max(enter, leave));
    const last = ['stream', 'shatter'].includes(changes[i + 1]?.kind) ? sample(model.group) : null;
    cuttable(model.group, cut);
    turn.add(model.group);
    return { ...model, first, last, cut, born, length };
  });

  // Long thin pieces that point where they go.
  const streaks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.014, 0.014), new THREE.MeshBasicMaterial({ toneMapped: false }), N);
  // Flat glass triangles for the burst.
  const shard = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.16, -0.1, 0), new THREE.Vector3(0.2, -0.04, 0), new THREE.Vector3(-0.02, 0.19, 0)]);
  shard.computeVertexNormals();
  const shards = new THREE.InstancedMesh(shard, new THREE.MeshStandardMaterial({ metalness: 0.75, roughness: 0.2, side: THREE.DoubleSide }), SHARDS);
  for (const m of [streaks, shards]) { m.frustumCulled = false; turn.add(m); }
  const white = new THREE.Color(0xffffff);
  const dummy = new THREE.Object3D(), color = new THREE.Color(), X = new THREE.Vector3(1, 0, 0);
  const here = new THREE.Vector3(), before = new THREE.Vector3();

  // Where one streak is, at its own progress u. Neighbors bend together, so the stream makes waves.
  function path(target, a, b, u, n) {
    const bend = Math.sin(Math.PI * u), e = smooth(u);
    target.lerpVectors(a, b, e);
    target.x += bend * (Math.sin(a.y * 1.5 + u * 4) * 0.9 + (noise(n + 3) - 0.5) * 0.9);
    target.y += bend * (Math.sin(a.x * 1.1 + u * 5) * 1.1 + (noise(n + 4) - 0.5) * 0.9);
    target.z += bend * (Math.cos(a.x * 0.9 + a.y * 1.2 + u * 6) * 1.5 + (noise(n + 5) - 0.5) * 0.5);
    return target;
  }

  function stream(k, from, to, tint) {
    const tinted = tint && new THREE.Color(tint);
    const low = Math.min(from.last[0].s, to.first[0].s) - 0.4, high = Math.max(from.last[N - 1].s, to.first[N - 1].s) + 0.4;
    from.group.visible = to.group.visible = true;
    from.cut.uSide.value = 1; from.cut.uFront.value = low + (high - low) * k / 0.6;
    to.cut.uSide.value = -1; to.cut.uFront.value = low + (high - low) * (k - 0.4) / 0.6;
    streaks.visible = true;
    for (let n = 0; n < N; n++) {
      const a = from.last[n], b = to.first[n];
      const start = 0.6 * (a.s - low) / (high - low), end = 0.4 + 0.6 * (b.s - low) / (high - low);
      const u = (k - start) / (end - start);
      if (u <= 0 || u >= 1) { dummy.scale.setScalar(0); dummy.updateMatrix(); streaks.setMatrixAt(n, dummy.matrix); continue; }
      path(here, a.at, b.at, u, n);
      path(before, a.at, b.at, Math.max(0, u - 0.07), n);
      const step = before.subVectors(here, before), length = step.length();
      dummy.position.copy(here);
      if (length > 1e-4) dummy.quaternion.setFromUnitVectors(X, step.divideScalar(length));
      dummy.scale.set(0.04 + Math.min(0.55, length * (0.6 + noise(n + 6))), 0.7 + noise(n + 8), 0.7 + noise(n + 8));
      dummy.updateMatrix();
      streaks.setMatrixAt(n, dummy.matrix);
      const glint = noise(n + 9) > 0.96 ? 2.2 : 0.8 + noise(n + 10) * 0.5;
      color.copy(a.color).lerp(b.color, smooth(u));
      if (tinted) color.lerp(tinted, 0.85 * Math.sin(Math.PI * u) ** 0.4);
      const shade = tinted ? [0.12, 0.35, 0.7, 1, 1.15][n % 5] : 1;
      if (tinted && n % 23 === 0) color.lerp(white, 0.7);
      streaks.setColorAt(n, color.multiplyScalar(glint * shade));
    }
    streaks.instanceMatrix.needsUpdate = true;
    if (streaks.instanceColor) streaks.instanceColor.needsUpdate = true;
  }

  // The old object breaks into glass. The new one hits the screen from inside the burst.
  function shatter(k, from, to) {
    const hit = (k - 0.22) / 0.78;
    if (k < 0.22) { from.group.visible = true; from.group.scale.setScalar(1 - k * 0.5); }
    else { to.group.visible = true; to.group.scale.setScalar(1 + 0.22 * Math.exp(-hit * 5) * Math.cos(hit * 13) - 0.6 * Math.exp(-hit * 16)); }
    const u = clamp((k - 0.18) / 0.82);
    shards.visible = k > 0.18;
    for (let n = 0; n < SHARDS; n++) {
      const p = from.last[Math.floor((n + 0.5) / SHARDS * N)];
      const reach = (1 - Math.exp(-u * 3.2)) * (1.5 + noise(n + 11) * 4);
      const angle = Math.atan2(p.at.y, p.at.x) + (noise(n + 12) - 0.5) * 1.4;
      dummy.position.set(p.at.x + Math.cos(angle) * reach, p.at.y + Math.sin(angle) * reach - u * u * 2.2, p.at.z + (noise(n + 13) - 0.4) * reach * 1.3);
      dummy.rotation.set(n + u * (4 + noise(n) * 9), n * 2 + u * 6, n * 3);
      dummy.scale.setScalar((0.35 + noise(n + 14) * 1.1) * (1 - smooth((u - 0.55) / 0.45)));
      dummy.updateMatrix();
      shards.setMatrixAt(n, dummy.matrix);
      shards.setColorAt(n, color.copy(p.color).lerp(new THREE.Color(0xdde4ff), noise(n + 15) * 0.55));
    }
    shards.instanceMatrix.needsUpdate = true;
    shards.instanceColor.needsUpdate = true;
  }

  function draw(t) {
    const j = changes.findIndex((c) => t >= c.from && t < c.to);
    const now = Math.max(0, changes.findLastIndex((c) => t >= c.to));
    models.forEach((m, i) => {
      m.group.visible = j < 0 && i === now;
      m.group.scale.setScalar(1); m.group.position.set(0, 0, 0); m.group.rotation.set(0, 0, 0);
      m.cut.uSide.value = 0;
    });
    streaks.visible = shards.visible = false;
    turn.rotation.set(0.08 + Math.sin(t * 0.8) * 0.05, Math.sin(t * 0.9) * 0.34 * sway, 0);
    turn.position.y = Math.sin(t * 1.7) * 0.08;
    turn.updateMatrixWorld(true);
    // Each shot pushes in slowly.
    const s = shots[Math.max(0, shots.findLastIndex((x) => t >= x.start))];
    camera.position.z = 14.5 - 1.1 * clamp((t - s.start) / (s.end - s.start));
    for (const i of j < 0 ? [now] : [j - 1, j]) {
      const m = models[i];
      m.update(Math.max(0, t - m.born), m.length, t);
      m.cut.uInverse.value.copy(turn.matrixWorld).invert();
    }
    if (j >= 0) {
      const c = changes[j], k = (t - c.from) / (c.to - c.from), from = models[j - 1], to = models[j];
      if (c.kind === 'stream') stream(k, from, to, shots[j].tint);
      if (c.kind === 'shatter') shatter(k, from, to);
      if (c.kind === 'flip') {
        // Turn to the edge, change, and turn back.
        const half = k < 0.5, m = half ? from : to, e = half ? Math.pow(k * 2, 3) : -Math.pow(2 - k * 2, 3);
        m.group.visible = true;
        m.group.rotation.y = e * Math.PI / 2 - turn.rotation.y * Math.abs(e);
        m.group.scale.setScalar(1 - 0.18 * Math.sin(Math.PI * k));
      }
      if (c.kind === 'rise') {
        const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        from.group.visible = to.group.visible = true;
        from.group.position.y = e * away; from.group.rotation.x = -e * 0.9;
        to.group.position.y = (e - 1) * away; to.group.rotation.x = (1 - e) * 0.9;
      }
    }
    renderer.render(scene, camera);
  }

  return (t) => {
    const moving = changes.some((c) => c.from < c.to && t > c.from - SHUTTER && t < c.to + SHUTTER);
    const count = moving ? BLUR : idleBlur;
    for (let i = 0; i < count; i++) {
      draw(t + (count > 1 ? (i / (count - 1) - 0.5) * SHUTTER : 0));
      screen.globalAlpha = 1 / (i + 1);
      screen.drawImage(renderer.domElement, 0, 0);
    }
  };
}
