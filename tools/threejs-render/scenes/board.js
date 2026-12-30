// Objects of the board layout. Each one fills its element and returns update(t).
// t is the video time in seconds. "at" is the video time of a spoken word (from "on" in the script).
export const clamp = (x) => Math.min(1, Math.max(0, x));
export const ease = (x) => 1 - Math.pow(1 - clamp(x), 4);
// Goes a little past the end and then settles.
export const soft = (x) => { const k = clamp(x) - 1; return 1 + 2.2 * k ** 3 + 1.2 * k ** 2; };
export const noise = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
const comma = (n) => Math.round(n).toLocaleString('en-US');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
const tag = (d) => (d.tag ? `<div class="tag">${esc(d.tag)}</div>` : '');
const item = (x) => (typeof x === 'object' ? x : { text: x });
// With no cue, the parts come one after the other.
const when = (x, start, i) => x.at ?? start + 0.15 + i * 0.16;
const pop = (el, k, from = 'translateY(46px)') => { el.style.opacity = clamp(k * 1.6); el.style.transform = k >= 1 ? '' : `${from.replace(/-?[\d.]+(?=px)/, (v) => v * (1 - k))} scale(${0.9 + 0.1 * k})`; };
// The empty card shows before its word, so the screen is never empty.
const fill = (card, k, from) => {
  pop(card, k, from);
  card.style.opacity = 0.3 + 0.7 * clamp(k * 1.6);
  if (k <= 0) card.style.transform = '';
  for (const c of card.children) c.style.opacity = clamp(k * 1.6);
};
export const objects = {};

// One large number that counts up. value, from, prefix, suffix, label, tag
objects.counter = (el, d, start) => {
  el.innerHTML = `${tag(d)}<div class="big"></div><div class="label">${esc(d.label)}</div>
    <div style="height:14px;margin:56px 40px 0;border-radius:7px;background:#ffffff14"><i style="display:block;height:100%;border-radius:7px;background:var(--a);box-shadow:0 0 30px var(--a)"></i></div>`;
  const big = el.querySelector('.big'), bar = el.querySelector('i'), at = d.at ?? start;
  const full = `${d.prefix ?? ''}${comma(d.value)}${d.suffix ?? ''}`;
  big.style.fontSize = `${Math.min(300, 1500 / full.length)}px`;
  return (t) => {
    const k = ease((t - at) / (d.value < 100 ? 0.5 : 1.1));
    big.textContent = `${d.prefix ?? ''}${comma((d.from ?? 0) + (d.value - (d.from ?? 0)) * k)}${d.suffix ?? ''}`;
    // No value shows before its word.
    big.style.opacity = d.at && t < at ? 0 : 1;
    big.style.transform = `scale(${1 + 0.06 * Math.sin(Math.PI * clamp((t - at - 0.75) / 0.4))})`;
    bar.style.width = `${k * 100}%`;
  };
};

// Strong words. lines: [{text, accent, strike, on}]
objects.title = (el, d, start) => {
  const lines = d.lines.map(item), long = Math.max(...lines.map((l) => l.text.length));
  el.innerHTML = tag(d) + lines.map((l) => `<div style="text-align:center;font-weight:700;line-height:1.12;letter-spacing:-.03em;font-size:${Math.min(190, 1560 / long)}px;color:${l.accent ? `var(--${l.accent})` : 'inherit'}"><span style="position:relative;display:inline-block">${esc(l.text)}<i style="position:absolute;left:-2%;top:52%;height:12px;border-radius:6px;background:var(--red)"></i></span></div>`).join('');
  const rows = [...el.querySelectorAll('div:not(.tag)')];
  return (t) => rows.forEach((r, i) => {
    const at = when(lines[i], start, i);
    pop(r, soft((t - at) / 0.4), 'translateY(90px)');
    r.querySelector('i').style.width = lines[i].strike ? `${ease((t - (lines[i].strikeAt ?? at + 0.45)) / 0.35) * 104}%` : 0;
  });
};

// A page of facts. title, note, rows: [{name, value, on}]
objects.table = (el, d, start) => {
  el.innerHTML = `${tag(d)}<div class="card" style="overflow:hidden"><div style="padding:36px 44px;background:#ffffff0d;font-weight:700;font-size:76px">${esc(d.title)}<div style="font:500 34px Mono;color:var(--muted);margin-top:6px">${esc(d.note)}</div></div>
    ${d.rows.map((r) => `<div class="row" style="position:relative;display:flex;justify-content:space-between;align-items:center;padding:38px 44px;border-top:3px solid var(--line);font-size:50px;font-weight:500"><b style="position:absolute;inset:0;background:var(--a);opacity:0"></b><span>${esc(r.name)}</span><span class="v" style="font:600 50px Mono;color:var(--${r.accent ?? 'a'})">${esc(r.value)}</span></div>`).join('')}</div>`;
  const rows = [...el.querySelectorAll('.row')];
  return (t) => rows.forEach((r, i) => {
    const at = when(d.rows[i], start, i + 1), k = soft((t - at) / 0.35);
    pop(r.querySelector('.v'), k, 'translateX(80px)');
    r.querySelector('b').style.opacity = t < at ? 0 : 0.26 * (1 - ease((t - at) / 0.9)) + 0.03;
  });
};

// Exact words with a source. text, by
objects.quote = (el, d, start) => {
  const words = d.text.split(' ');
  el.innerHTML = `${tag(d)}<div class="card" style="padding:70px 60px;border-left:14px solid var(--a)"><div style="font-size:210px;line-height:.75;height:110px;color:var(--a);font-weight:700">“</div>
    <div style="font-size:82px;font-weight:700;line-height:1.2;letter-spacing:-.02em">${words.map((w) => `<span class="w">${esc(w)}</span>`).join(' ')}</div>
    <div style="margin-top:52px;font:500 36px Mono;color:var(--muted)">${esc(d.by)}</div></div>`;
  const spans = [...el.querySelectorAll('.w')];
  return (t) => spans.forEach((s, i) => { s.style.opacity = 0.14 + 0.86 * ease((t - (d.at ?? start) - 0.15 - i * 0.11) / 0.25); });
};

// Steps that lead to each other, from top to bottom. nodes: [{text, note, accent, on}]
objects.path = (el, d, start) => {
  const nodes = d.nodes.map(item);
  el.innerHTML = tag(d) + nodes.map((n, i) => `${i ? '<div class="j" style="height:92px;width:8px;margin:0 auto;transform-origin:top;border-radius:4px;background:var(--a);box-shadow:0 0 24px var(--a)"></div>' : ''}
    <div class="card n" style="padding:44px 50px;text-align:center;border-color:var(--${n.accent ?? 'line'})"><div style="font-size:72px;font-weight:700">${esc(n.text)}</div>${n.note ? `<div style="font:500 36px Mono;color:var(--muted);margin-top:10px">${esc(n.note)}</div>` : ''}</div>`).join('');
  const cards = [...el.querySelectorAll('.n')], joins = [...el.querySelectorAll('.j')];
  return (t) => cards.forEach((c, i) => {
    const at = when(nodes[i], start, i);
    fill(c, soft((t - at) / 0.4));
    if (i) joins[i - 1].style.transform = `scaleY(${ease((t - at + 0.25) / 0.3)})`;
  });
};

// One dot for each thing. label, stages: [{value, note, accent, on}]. It draws the true number of dots.
objects.dots = (el, d, start) => {
  const last = d.stages[d.stages.length - 1].value, W = 940, H = 640, step = Math.sqrt((W * H) / last), cols = Math.floor(W / step);
  el.innerHTML = `${tag(d)}<div class="big" style="font-size:170px"></div><div class="label" style="margin:14px 0 34px"></div><canvas width="${W}" height="${H + 20}"></canvas>`;
  const [big, label, canvas] = ['.big', '.label', 'canvas'].map((s) => el.querySelector(s)), g = canvas.getContext('2d');
  const colors = d.stages.map((s) => getComputedStyle(document.documentElement).getPropertyValue(`--${s.accent ?? 'green'}`));
  const size = Math.max(2, step * 0.62);
  return (t) => {
    let n = 0, now = 0;
    d.stages.forEach((s, i) => { const at = when(s, start, i * 8); if (t >= at) { n += (s.value - n) * ease((t - at) / 1.2); now = i; } });
    n = Math.round(n);
    big.style.opacity = n ? 1 : 0; label.style.opacity = n ? 1 : 0;
    big.textContent = comma(n); big.style.color = colors[now]; label.textContent = d.stages[now].note ?? '';
    g.clearRect(0, 0, W, H + 20);
    // The empty places show from the start, with a light that moves across, so the screen is never empty.
    const sweep = ((t - start) / 1.6) * (W + H);
    g.fillStyle = '#a9b6c6';
    for (let i = n; i < last; i++) {
      const x = (i % cols) * step, y = Math.floor(i / cols) * step;
      g.globalAlpha = 0.13 + 0.5 * Math.max(0, 1 - Math.abs(x + y - sweep) / 170);
      g.fillRect(x, y, size, size);
    }
    for (let i = 0; i < n; i++) {
      g.fillStyle = colors[d.stages.findIndex((s) => i < s.value)];
      g.globalAlpha = 0.72 + 0.28 * Math.sin(t * 3 + noise(i) * 30);
      g.fillRect((i % cols) * step, Math.floor(i / cols) * step, size, size);
    }
  };
};

// A list with numbers. items: [{text, note, on}]
objects.cards = (el, d, start) => {
  const items = d.items.map(item);
  el.innerHTML = tag(d) + items.map((x, i) => `<div class="card n" style="display:flex;align-items:center;gap:40px;padding:44px 48px;margin-bottom:28px"><div style="font:700 60px Mono;color:var(--a)">${i + 1}</div><div><div style="font-size:70px;font-weight:700;line-height:1.1">${esc(x.text)}</div>${x.note ? `<div style="font:500 35px Mono;color:var(--muted);margin-top:8px">${esc(x.note)}</div>` : ''}</div></div>`).join('');
  const cards = [...el.querySelectorAll('.n')];
  return (t) => cards.forEach((c, i) => {
    const at = when(items[i], start, i), hot = t >= at && !(t >= (items[i + 1]?.at ?? 1e9));
    fill(c, soft((t - at) / 0.4), 'translateX(-60px)');
    c.style.borderColor = hot ? 'var(--a)' : '';
  });
};

// A search page. query, results: [{text, note, on}], verdict: {text, accent, on}
objects.search = (el, d, start) => {
  el.innerHTML = `${tag(d)}<div class="card" style="border-radius:70px;padding:34px 50px;font-size:52px;font-weight:500;white-space:nowrap;border-color:var(--a)"><span style="color:var(--muted)">⌕ </span><span class="q"></span><span class="c" style="color:var(--a)">|</span></div>
    ${d.results.map((r) => `<div class="r" style="margin:34px 10px 0;padding:28px 34px;border-left:8px solid var(--line)"><div style="font-size:58px;font-weight:700">${esc(r.text)}</div><div style="font:400 36px Inter;color:var(--muted);margin-top:6px">${esc(r.note)}</div></div>`).join('')}
    ${d.verdict ? `<div class="v" style="align-self:center;margin-top:60px;padding:22px 54px;border-radius:24px;font-size:74px;font-weight:700;color:#04140a;background:var(--${d.verdict.accent ?? 'green'})">${esc(d.verdict.text)}</div>` : ''}`;
  const q = el.querySelector('.q'), rows = [...el.querySelectorAll('.r')], v = el.querySelector('.v');
  return (t) => {
    q.textContent = d.query.slice(0, Math.max(0, Math.floor((t - start - 0.2) * 20)));
    el.querySelector('.c').style.opacity = t % 0.8 < 0.45 ? 1 : 0;
    rows.forEach((r, i) => pop(r, soft((t - when(d.results[i], start + 1, i)) / 0.35)));
    if (v) pop(v, soft((t - when(d.verdict, start + 1.4, rows.length)) / 0.4), 'translateY(120px)');
  };
};

// Values side by side. bars: [{name, value, label, accent, on}]
objects.bars = (el, d, start) => {
  const max = d.max ?? Math.max(...d.bars.map((b) => b.value));
  el.innerHTML = `${tag(d)}<div style="display:flex;gap:34px;height:900px;align-items:flex-end;border-bottom:5px solid var(--line)">${d.bars.map((b) => `<div style="flex:1;text-align:center"><div class="l" style="font:700 52px Mono;margin-bottom:16px">${esc(b.label ?? comma(b.value))}</div><div class="b" style="border-radius:20px 20px 0 0;background:linear-gradient(var(--${b.accent ?? d.accent ?? 'green'}),#0b111766)"></div></div>`).join('')}</div>
    <div style="display:flex;gap:34px;margin-top:24px">${d.bars.map((b) => `<div style="flex:1;text-align:center;font-size:42px;font-weight:500">${esc(b.name)}</div>`).join('')}</div>`;
  const bars = [...el.querySelectorAll('.b')], labels = [...el.querySelectorAll('.l')];
  return (t) => bars.forEach((b, i) => { const k = soft((t - when(d.bars[i], start, i)) / 0.6); b.style.height = `${Math.max(0, k * d.bars[i].value / max) * 780}px`; labels[i].style.opacity = clamp(k * 1.5); });
};

// A 2 x 2 choice. cols: [a, b], rows: [a, b], cells: 4 of {value, note, accent, on}
objects.matrix = (el, d, start) => {
  const head = (s) => `<div style="font-size:42px;font-weight:700;text-align:center;align-self:center">${esc(s)}</div>`;
  const cell = (c) => `<div class="card n" style="height:360px;display:flex;flex-direction:column;justify-content:center;text-align:center;border-color:var(--${c.accent ?? 'line'})"><div style="font:700 74px Mono;color:var(--${c.accent ?? 'text'})">${esc(c.value)}</div><div style="font-size:38px;margin-top:14px;color:var(--muted)">${esc(c.note)}</div></div>`;
  el.innerHTML = `${tag(d)}<div style="display:grid;grid-template-columns:170px 1fr 1fr;gap:24px"><i></i>${d.cols.map(head).join('')}${[0, 1].map((r) => head(d.rows[r]) + cell(d.cells[r * 2]) + cell(d.cells[r * 2 + 1])).join('')}</div>`;
  const cells = [...el.querySelectorAll('.n')];
  return (t) => cells.forEach((c, i) => fill(c, soft((t - when(d.cells[i], start, i)) / 0.4)));
};
