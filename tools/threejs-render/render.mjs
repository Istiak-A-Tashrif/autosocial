#!/usr/bin/env node
// Deterministic headless Three.js frame capture.
//
// Plain node. No dependency beyond `three`, and the page loads that itself.
// Chrome renders the page. The DevTools protocol drives the frames. The bundled
// ffmpeg muxes the PNG sequence to MP4.
//
//   node render.mjs --page selftest.html --frames 240 --fps 30 \
//        --out "../../renders/%DATE%/three-selftest - master.mp4"

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');

const WIN = process.platform === 'win32';
const CHROME = process.env.CHROME_PATH ?? (WIN
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const FFMPEG = 'ffmpeg';
const FFPROBE = 'ffprobe';

const WIDTH = 1080;
const HEIGHT = 1920;

// ---------------------------------------------------------------- helpers

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function parseArgs(argv) {
  const args = {
    page: 'selftest.html',
    frames: 240,
    fps: 30,
    workers: 1,
    out: path.join(REPO, 'renders', today(), 'three-selftest - master.mp4'),
    framesDir: path.join(REPO, 'work', today(), 'three-selftest'),
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--page') args.page = argv[++i];
    else if (flag === '--frames') args.frames = Number(argv[++i]);
    else if (flag === '--fps') args.fps = Number(argv[++i]);
    else if (flag === '--out') args.out = argv[++i];
    else if (flag === '--frames-dir') args.framesDir = argv[++i];
    else if (flag === '--workers') args.workers = Number(argv[++i]);
    // Still frames for a fast check, for example 30,90. No video is made.
    else if (flag === '--list') args.list = argv[++i].split(',').map(Number);
    else throw new Error(`unknown flag: ${flag}`);
  }
  if (args.list) args.frames = args.list.length;
  if (!Number.isInteger(args.workers) || args.workers < 1) throw new Error('--workers must be a positive integer');
  if (!Number.isInteger(args.frames) || args.frames < 1) throw new Error('--frames must be a positive integer');
  if (!Number.isFinite(args.fps) || args.fps <= 0) throw new Error('--fps must be a positive number');
  args.out = args.out.replaceAll('%DATE%', today());
  args.framesDir = args.framesDir.replaceAll('%DATE%', today());
  return args;
}

async function waitFor(fn, { timeout = 30000, every = 100, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      last = err;
    }
    await new Promise((r) => setTimeout(r, every));
  }
  throw new Error(`timeout after ${timeout}ms waiting for ${label}${last ? ` (last error: ${last.message})` : ''}`);
}

// ------------------------------------------------------------- static server

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

function startServer(root) {
  const server = http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://127.0.0.1');
      const rel = decodeURIComponent(pathname).replace(/^\/+/, '');
      const file = path.resolve(root, rel || 'index.html');
      if (file !== root && !file.startsWith(root + path.sep)) {
        res.writeHead(403).end('forbidden');
        return;
      }
      const body = await fsp.readFile(file);
      res.writeHead(200, {
        'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
        'content-length': body.length,
        'cache-control': 'no-store',
      });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

// -------------------------------------------------------------- devtools client

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      const entry = msg.id && this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      if (msg.error) entry.reject(new Error(`${msg.error.message} (code ${msg.error.code})`));
      else entry.resolve(msg.result);
    });
    ws.addEventListener('close', () => {
      for (const entry of this.pending.values()) entry.reject(new Error('devtools socket closed'));
      this.pending.clear();
    });
  }

  send(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression, awaitPromise = true) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
    if (res.exceptionDetails) {
      const detail = res.exceptionDetails.exception?.description ?? res.exceptionDetails.text;
      throw new Error(`page exception: ${detail}`);
    }
    return res.result?.value;
  }
}

function connect(url) {
  const ws = new WebSocket(url);
  return new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve(new CDP(ws)), { once: true });
    ws.addEventListener('error', () => reject(new Error(`cannot connect to ${url}`)), { once: true });
  });
}

// ------------------------------------------------------------------- processes

function run(cmd, args, { cwd, label = cmd } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${label} exited ${code}\n${stderr || stdout}`));
    });
  });
}

// ----------------------------------------------------------------------- main

// One browser. It captures the frames in `slice`.
async function capture(args, pageUrl, framesDir, slice, first, done) {
  const userDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'threejs-render-'));
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--mute-audio',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--disable-features=Translate,MediaRouter',
    '--force-device-scale-factor=1',
    `--window-size=${WIDTH},${HEIGHT}`,
    // Use the GPU on macOS. Software WebGL is too slow for full scenes.
    ...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    'about:blank',
  ], { stdio: 'ignore', windowsHide: true });

  let cdp;
  try {
    const portFile = path.join(userDir, 'DevToolsActivePort');
    const debugPort = await waitFor(async () => {
      if (!fs.existsSync(portFile)) return null;
      const line = (await fsp.readFile(portFile, 'utf8')).split('\n')[0].trim();
      return line ? Number(line) : null;
    }, { label: 'chrome DevToolsActivePort', timeout: 30000 });
    console.log(`chrome    pid ${chrome.pid}  devtools 127.0.0.1:${debugPort}`);

    const target = await waitFor(async () => {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      const list = await res.json();
      return list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl) ?? null;
    }, { label: 'chrome page target', timeout: 30000 });

    cdp = await connect(target.webSocketDebuggerUrl);

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url: pageUrl });

    await waitFor(async () => cdp.evaluate('window.__ready === true', false), {
      label: 'window.__ready',
      timeout: 60000,
    });

    if (first) {
    const webgl = await cdp.evaluate(
      `(() => {
         const gl = document.querySelector('canvas')?.getContext('webgl2');
         return gl ? gl.getParameter(gl.VERSION) + ' | ' + gl.getParameter(gl.RENDERER) : 'no webgl2';
       })()`,
      false
    );
    console.log(`webgl     ${webgl}`);
    }

    for (const i of slice) {
      await cdp.evaluate(`new Promise((resolve, reject) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          try {
            window.__setFrame(${args.list ? args.list[i] : i});
            requestAnimationFrame(() => requestAnimationFrame(() => resolve('ok')));
            setTimeout(() => resolve('ok'), 500);
          } catch (err) {
            reject(new Error(String((err && err.message) || err)));
          }
        };
        requestAnimationFrame(finish);
        setTimeout(finish, 500);
      })`);

      const shot = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        fromSurface: true,
        captureBeyondViewport: false,
        clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1 },
      });
      const buf = Buffer.from(shot.data, 'base64');
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      if (width !== WIDTH || height !== HEIGHT) {
        throw new Error(`frame ${i} is ${width}x${height}, expected ${WIDTH}x${HEIGHT}`);
      }
      await fsp.writeFile(path.join(framesDir, `frame_${String(i).padStart(4, '0')}.png`), buf);
      done.count++;
      if (done.count === 1 || done.count % 300 === 0) process.stdout.write(`captured  ${done.count}/${args.frames}
`);
    }
  } finally {
    if (cdp) await cdp.send('Browser.close').catch(() => {});
    if (!chrome.killed) chrome.kill();
    await fsp.rm(userDir, { recursive: true, force: true }).catch(() => {});
  }
}


async function main() {
  const args = parseArgs(process.argv.slice(2));

  const framesDir = path.resolve(HERE, args.framesDir);
  const outFile = path.resolve(HERE, args.out);
  await fsp.mkdir(framesDir, { recursive: true });
  await fsp.mkdir(path.dirname(outFile), { recursive: true });

  for (const file of await fsp.readdir(framesDir)) {
    if (/^frame_\d{4}\.png$/.test(file)) await fsp.rm(path.join(framesDir, file));
  }

  const { server, port } = await startServer(HERE);
  const pageUrl = `http://127.0.0.1:${port}/${args.page}`;

  console.log(`page      ${pageUrl}`);
  console.log(`frames    ${args.frames} @ ${args.fps}fps  ${WIDTH}x${HEIGHT}`);
  console.log(`frames    ${framesDir}`);
  console.log(`out       ${outFile}`);

  const started = Date.now(), done = { count: 0 };
  try {
    // Each browser takes one part of the video. All parts go to the same folder.
    const size = Math.ceil(args.frames / args.workers);
    const slices = Array.from({ length: args.workers }, (_, w) => Array.from({ length: args.frames }, (_, i) => i).slice(w * size, (w + 1) * size)).filter((x) => x.length);
    const results = await Promise.allSettled(slices.map((slice, w) => capture(args, pageUrl, framesDir, slice, w === 0, done)));
    const failed = results.find((r) => r.status === 'rejected');
    if (failed) throw failed.reason;
    console.log(`captured  ${args.frames} frames in ${((Date.now() - started) / 1000).toFixed(1)}s`);
    if (args.list) return 0;

    const written = (await fsp.readdir(framesDir)).filter((f) => /^frame_\d{4}\.png$/.test(f));
    if (written.length !== args.frames) {
      throw new Error(`frame count on disk is ${written.length}, expected ${args.frames}`);
    }

    await run(FFMPEG, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-framerate', String(args.fps),
      '-start_number', '0',
      '-i', 'frame_%04d.png',
      '-frames:v', String(args.frames),
      '-vf', `scale=${WIDTH}:${HEIGHT}`,
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
      '-r', String(args.fps),
      '-movflags', '+faststart',
      '-an',
      outFile,
    ], { cwd: framesDir, label: 'ffmpeg' });
    console.log('muxed     ok');

    const probe = await run(FFPROBE, [
      '-hide_banner', '-v', 'error',
      '-show_entries', 'stream=codec_name,profile,width,height,pix_fmt,r_frame_rate,nb_frames',
      '-show_entries', 'format=format_name,duration,size',
      '-of', 'default=noprint_wrappers=1',
      outFile,
    ], { label: 'ffprobe' });
    console.log('--- ffprobe ---');
    process.stdout.write(probe.stdout);

    const finalCount = (await fsp.readdir(framesDir)).filter((f) => /^frame_\d{4}\.png$/.test(f)).length;
    console.log(`frames on disk: ${finalCount}  (${framesDir})`);
  } finally {
    server.close();
  }

  return 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(`FAILED: ${err.message}`);
    process.exit(1);
  }
);
