/* Video to GIF: crop a passage of a video and export it as an animated GIF.
   Everything runs in the browser. Frames are grabbed from a hidden <video>,
   drawn to a canvas and encoded with gifenc (js/tools/gif-encoder.js),
   in a Web Worker when the page is served over http(s), on the page otherwise. */
(() => {
'use strict';

const $ = s => document.querySelector(s);
const vid = $('#vid'), cap = $('#cap'), tv = $('#tv'), vwrap = $('#vwrap'), crop = $('#crop'),
      screenEl = $('#screen'), tl = $('#tl'), strip = $('#strip'), sel = $('#sel'), ph = $('#ph'), stage = $('#stage');
const PLAY = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z" fill="currentColor"/></svg>';
const KEYS = ['loop', 'fps', 'pref', 'colors', 'speed', 'repeat', 'dither', 'pal', 'ratioKey'];
const STORE = 'bm-video-to-gif-v1', MIN = 0.1;
const S = {name: '', url: '', vw: 0, vh: 0, dur: 0, crop: {x: 0, y: 0, w: 0, h: 0}, a: 0, b: 4, ratioKey: '0', ratio: 0,
           loop: true, fps: 12, pref: 480, colors: 256, speed: 1, repeat: 0, dither: false, pal: 'g',
           busy: false, worker: false, fh: false, fv: false};

/* Settings are remembered between visits (not the video, not the crop). */
const pick = o => { const r = {}; for (const k of KEYS) if (o && k in o) r[k] = o[k]; return r; };
try { Object.assign(S, pick(JSON.parse(localStorage.getItem(STORE) || '{}'))); } catch (e) {}
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(pick(S))); } catch (e) {} };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const nf = (n, d = 0) => n.toLocaleString('en-US', {minimumFractionDigits: d, maximumFractionDigits: d});
const tc = t => {
  const cs = Math.round(Math.max(0, t || 0) * 100), m = Math.floor(cs / 6000), s = (cs % 6000) / 100;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2);
};
const parseT = v => {
  v = String(v).trim().replace(',', '.');
  if (!v) return NaN;
  const p = v.split(':').map(Number);
  return p.some(isNaN) ? NaN : p.reduce((a, x) => a * 60 + x, 0);
};
const fsize = n => n < 1048576 ? nf(Math.max(1, n / 1024)) + ' KB' : nf(n / 1048576, 1) + ' MB';
const once = (el, ev) => new Promise(r => el.addEventListener(ev, r, {once: true}));
const ratioVal = k => k === 'v' ? (S.vw / S.vh || 0) : k.includes('/') ? k.split('/')[0] / k.split('/')[1] : +k;

/* ---------- loading ---------- */
const fileIn = $('#file');
document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => fileIn.click()));
fileIn.addEventListener('change', () => { if (fileIn.files[0]) load(fileIn.files[0]); fileIn.value = ''; });
const hasFile = e => [...(e.dataTransfer?.types || [])].includes('Files');
let dragN = 0;
addEventListener('dragenter', e => { if (hasFile(e)) { dragN++; document.body.classList.add('gif-dragging'); } });
addEventListener('dragleave', e => {
  if (hasFile(e)) { dragN = Math.max(0, dragN - 1); if (!dragN) document.body.classList.remove('gif-dragging'); }
});
addEventListener('dragover', e => { if (hasFile(e)) e.preventDefault(); });
addEventListener('drop', e => {
  if (!hasFile(e)) return;
  e.preventDefault(); dragN = 0; document.body.classList.remove('gif-dragging');
  const f = e.dataTransfer.files[0];
  if (f) load(f);
});

function load(f) {
  if (S.busy) stopJob();
  vid.pause();
  if (S.url) URL.revokeObjectURL(S.url);
  S.url = URL.createObjectURL(f); S.name = f.name; S.vw = S.vh = S.dur = 0;
  $('#err').hidden = true; clearResult();
  vid.src = S.url; cap.src = S.url; tv.src = S.url;
}
vid.addEventListener('loadedmetadata', () => {
  if (!vid.videoWidth) return showErr('This file has no video track your browser can show.');
  if (!isFinite(vid.duration)) {
    /* Some WebM files report an infinite duration until you seek to the end. */
    const h = () => {
      if (isFinite(vid.duration)) { vid.removeEventListener('durationchange', h); vid.currentTime = 0; init(); }
    };
    vid.addEventListener('durationchange', h); vid.currentTime = 1e7;
    return;
  }
  init();
});
vid.addEventListener('error', () => {
  if (S.url) showErr('Your browser can’t play this video. Try an MP4 encoded in H.264, or another browser.');
});
function showErr(m) {
  const e = $('#err'); e.textContent = m; e.hidden = false;
  $('#drop').hidden = false; vwrap.hidden = true; stage.classList.add('is-off');
  $('#pf').disabled = true; $('#fileInfo').hidden = true;
}

function init() {
  S.vw = vid.videoWidth; S.vh = vid.videoHeight; S.dur = vid.duration; S.ratio = ratioVal(S.ratioKey);
  let w = Math.round(S.vw * .7), h = Math.round(S.vh * .7);
  if (S.ratio) { if (w / h > S.ratio) w = Math.round(h * S.ratio); else h = Math.round(w / S.ratio); }
  S.crop = fixC({x: (S.vw - w) / 2, y: (S.vh - h) / 2, w, h});
  S.a = 0; S.b = Math.min(S.dur, 4);
  $('#drop').hidden = true; vwrap.hidden = false; stage.classList.remove('is-off');
  $('#pf').disabled = false; $('#fileInfo').hidden = false;
  $('#fname').textContent = S.name;
  $('#fmeta').textContent = S.vw + ' × ' + S.vh + ' · ' + tc(S.dur);
  $('#tdur').textContent = tc(S.dur);
  for (const id of ['#cx', '#cw']) $(id).max = S.vw;
  for (const id of ['#cy', '#ch']) $(id).max = S.vh;
  fit(); cropChanged(); rangeChanged(); lastW = tl.clientWidth; buildStrip();
}

/* ---------- layout ---------- */
function fit() {
  if (!S.vw) return;
  /* Leave room for the sticky navbar and the controls under the video. */
  const maxH = Math.max(200, Math.min(innerHeight - 360, 780));
  let w = screenEl.clientWidth, h = w * S.vh / S.vw;
  if (h > maxH) { h = maxH; w = h * S.vw / S.vh; }
  vwrap.style.width = w + 'px'; vwrap.style.height = h + 'px';
  paintCrop();
}
let lastW = 0, rT = 0;
const ro = new ResizeObserver(() => {
  fit();
  const w = tl.clientWidth;
  if (Math.abs(w - lastW) > 8) { lastW = w; clearTimeout(rT); rT = setTimeout(buildStrip, 250); }
});
ro.observe(screenEl); ro.observe(tl);
addEventListener('resize', fit);

/* ---------- crop frame (in video pixels) ---------- */
function fixC(c) {
  const w = clamp(Math.round(c.w), 1, S.vw), h = clamp(Math.round(c.h), 1, S.vh);
  return {x: clamp(Math.round(c.x), 0, S.vw - w), y: clamp(Math.round(c.y), 0, S.vh - h), w, h};
}
function paintCrop() {
  if (!S.vw) return;
  const kx = vwrap.clientWidth / S.vw, ky = vwrap.clientHeight / S.vh, c = S.crop;
  Object.assign(crop.style, {left: c.x * kx + 'px', top: c.y * ky + 'px', width: c.w * kx + 'px', height: c.h * ky + 'px'});
  crop.classList.toggle('is-locked', !!S.ratio);
  crop.classList.toggle('is-tiny', c.w * kx < 110 || c.h * ky < 40);
  $('#cdim').textContent = c.w + ' × ' + c.h;
  for (const k of ['x', 'y', 'w', 'h']) { const el = $('#c' + k); if (document.activeElement !== el) el.value = c[k]; }
}
function cropChanged() { paintCrop(); syncOut(); summary(); }
const pt = e => {
  const r = vwrap.getBoundingClientRect();
  return {x: clamp((e.clientX - r.left) / r.width * S.vw, 0, S.vw), y: clamp((e.clientY - r.top) / r.height * S.vh, 0, S.vh)};
};
let cd = null;
vwrap.addEventListener('pointerdown', e => {
  if (!S.vw || e.button > 0) return;
  const p = pt(e), h = e.target.dataset?.h, c = {...S.crop};
  if (h) cd = {m: 'r', h, c, old: c};
  else if (e.target.closest('.gif-crop')) cd = {m: 'm', c, p, old: c};
  else cd = {m: 'r', h: 'se', c: {x: p.x, y: p.y, w: 0, h: 0}, old: c, fresh: true};
  vwrap.setPointerCapture(e.pointerId); crop.classList.add('is-live'); e.preventDefault();
});
vwrap.addEventListener('pointermove', e => {
  if (!cd) return;
  const p = pt(e);
  S.crop = cd.m === 'm' ? moveC(cd, p) : resizeC(cd, p);
  paintCrop();
});
const cEnd = () => {
  if (!cd) return;
  if (cd.fresh && (S.crop.w < 6 || S.crop.h < 6)) S.crop = cd.old;  /* a click, not a drag */
  cd = null; crop.classList.remove('is-live'); cropChanged();
};
vwrap.addEventListener('pointerup', cEnd); vwrap.addEventListener('pointercancel', cEnd);
function moveC({c, p: o}, p) { return fixC({...c, x: c.x + p.x - o.x, y: c.y + p.y - o.y}); }
function resizeC({h, c}, p) {
  const L = c.x, T = c.y, R = c.x + c.w, B = c.y + c.h, r = S.ratio;
  if (h.length === 1) {
    let l = L, t = T, rr = R, b = B;
    if (h === 'e') rr = p.x; else if (h === 'w') l = p.x; else if (h === 'n') t = p.y; else b = p.y;
    return fixC({x: Math.min(l, rr), y: Math.min(t, b), w: Math.max(1, Math.abs(rr - l)), h: Math.max(1, Math.abs(b - t))});
  }
  const ax = h.includes('w') ? R : L, ay = h.includes('n') ? B : T, sx = p.x >= ax ? 1 : -1, sy = p.y >= ay ? 1 : -1;
  const mw = sx > 0 ? S.vw - ax : ax, mh = sy > 0 ? S.vh - ay : ay;
  let w = Math.abs(p.x - ax), hh = Math.abs(p.y - ay);
  if (r) { w = Math.min(Math.max(w, hh * r), mw, mh * r); hh = w / r; }
  else { w = Math.min(w, mw); hh = Math.min(hh, mh); }
  return fixC({x: sx > 0 ? ax : ax - w, y: sy > 0 ? ay : ay - hh, w, h: hh});
}
for (const k of ['x', 'y', 'w', 'h']) $('#c' + k).addEventListener('change', e => {
  const v = +e.target.value;
  if (!S.vw || !isFinite(v)) return paintCrop();
  const c = {...S.crop}, r = S.ratio;
  c[k] = Math.round(v); c.w = clamp(c.w, 2, S.vw); c.h = clamp(c.h, 2, S.vh);
  if (r) {
    if (k === 'h') { c.w = c.h * r; if (c.w > S.vw) { c.w = S.vw; c.h = c.w / r; } }
    else { c.h = c.w / r; if (c.h > S.vh) { c.h = S.vh; c.w = c.h * r; } }
  }
  S.crop = fixC(c); cropChanged();
});
function fitRatio(full) {
  const r = S.ratio, c = S.crop, cx = c.x + c.w / 2, cy = c.y + c.h / 2;
  let w = full ? S.vw : Math.sqrt(c.w * c.h * (r || c.w / c.h)), h = full && !r ? S.vh : w / (r || c.w / c.h);
  if (w > S.vw) { w = S.vw; h = r ? w / r : h; }
  if (h > S.vh) { h = S.vh; w = r ? h * r : w; }
  S.crop = fixC({x: full ? (S.vw - w) / 2 : cx - w / 2, y: full ? (S.vh - h) / 2 : cy - h / 2, w, h});
  cropChanged();
}
$('#full').addEventListener('click', () => fitRatio(true));

/* Flip: the frame stays on the same content; the preview, filmstrip and GIF are mirrored. */
function flip(f) {
  if (f === 'h') { S.fh = !S.fh; if (S.vw) S.crop.x = S.vw - S.crop.x - S.crop.w; }
  else { S.fv = !S.fv; if (S.vh) S.crop.y = S.vh - S.crop.y - S.crop.h; }
  applyFlip(); cropChanged(); buildStrip();
}
function applyFlip() {
  vid.style.transform = S.fh || S.fv ? 'scale(' + (S.fh ? -1 : 1) + ',' + (S.fv ? -1 : 1) + ')' : '';
  for (const b of $('#flip').children) b.setAttribute('aria-pressed', String(b.dataset.f === 'h' ? S.fh : S.fv));
}
$('#flip').addEventListener('click', e => { const b = e.target.closest('button'); if (b) flip(b.dataset.f); });

/* ---------- segmented controls & settings ---------- */
const SEGS = [['#ratio', 'ratioKey', String], ['#speed', 'speed', Number], ['#rep', 'repeat', Number]];
for (const [id, key, cast] of SEGS) $(id).addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  S[key] = cast(b.dataset.v); syncSeg(); persist();
  if (key === 'ratioKey') { S.ratio = ratioVal(S.ratioKey); if (S.ratio && S.vw) fitRatio(false); else cropChanged(); }
  else summary();
});
function syncSeg() {
  for (const [id, key] of SEGS) for (const b of $(id).children) b.setAttribute('aria-pressed', String(String(S[key]) === b.dataset.v));
}
const ow = $('#ow'), fps = $('#fps');
ow.addEventListener('input', () => { S.pref = +ow.value; syncOut(); summary(); persist(); });
fps.addEventListener('input', () => { S.fps = +fps.value; $('#fpsv').textContent = S.fps; summary(); persist(); });
$('#col').addEventListener('change', e => { S.colors = +e.target.value; persist(); });
$('#pal').addEventListener('change', e => { S.pal = e.target.value; persist(); });
$('#dit').addEventListener('change', e => { S.dither = e.target.checked; persist(); });
$('#loop').addEventListener('change', e => { S.loop = e.target.checked; persist(); });
const dims = () => {
  const cw = S.crop.w || 480, w = Math.max(2, Math.min(S.pref, cw));
  return {w, h: Math.max(2, Math.round(w * (S.crop.h || 270) / cw))};
};
function syncOut() {
  if (!S.crop.w) return;
  ow.min = Math.min(32, S.crop.w); ow.max = S.crop.w; ow.value = Math.min(S.pref, S.crop.w);
  const d = dims(); $('#owv').textContent = d.w + ' × ' + d.h + ' px';
}
const plan = () => { const step = S.speed / S.fps; return {step, n: Math.max(1, Math.floor((S.b - S.a) / step + 1e-6))}; };
function summary() {
  if (!S.dur) return;
  const {n} = plan(), d = dims();
  $('#sum').textContent = n + ' frame' + (n > 1 ? 's' : '') + ' · ' + d.w + ' × ' + d.h + ' px · ' + nf(n / S.fps, 1) + ' s';
  $('#warn').hidden = !(n > 450 || d.w * d.h * n > 80e6);
}

/* ---------- player & timeline ---------- */
function setIcon() {
  const p = vid.paused;
  $('#play').innerHTML = p ? PLAY : PAUSE;
  $('#play').setAttribute('aria-label', p ? 'Play' : 'Pause');
}
function toggle() {
  if (!S.dur) return;
  if (vid.paused) {
    if (S.loop && (vid.currentTime < S.a - .02 || vid.currentTime >= S.b - .02)) vid.currentTime = S.a;
    vid.play().catch(() => {});
  } else vid.pause();
}
function tick() {
  if (vid.paused) return;
  if (S.loop && vid.currentTime >= S.b) vid.currentTime = S.a;
  paintTL(); requestAnimationFrame(tick);
}
vid.addEventListener('play', () => { setIcon(); tick(); });
vid.addEventListener('pause', setIcon);
vid.addEventListener('ended', () => { if (S.loop) { vid.currentTime = S.a; vid.play().catch(() => {}); } });
vid.addEventListener('timeupdate', paintTL); vid.addEventListener('seeked', paintTL);
const step = d => { if (!S.dur) return; vid.pause(); vid.currentTime = clamp(vid.currentTime + d, 0, S.dur); };
$('#play').addEventListener('click', toggle);
$('#back').addEventListener('click', () => step(-1 / 30)); $('#fwd').addEventListener('click', () => step(1 / 30));
$('#setA').addEventListener('click', () => setA()); $('#setB').addEventListener('click', () => setB());
function setA(t = vid.currentTime) {
  const len = S.b - S.a; S.a = clamp(t, 0, S.dur);
  if (S.b - S.a < MIN) S.b = Math.min(S.dur, S.a + Math.max(len, 1));
  if (S.b - S.a < MIN) S.a = Math.max(0, S.b - MIN);
  rangeChanged();
}
function setB(t = vid.currentTime) {
  const len = S.b - S.a; S.b = clamp(t, 0, S.dur);
  if (S.b - S.a < MIN) S.a = Math.max(0, S.b - Math.max(len, 1));
  if (S.b - S.a < MIN) S.b = Math.min(S.dur, S.a + MIN);
  rangeChanged();
}
function rangeChanged() { paintTL(); syncRange(); summary(); }
function syncRange() {
  for (const [id, k] of [['#ta', 'a'], ['#tb', 'b']]) { const el = $(id); if (document.activeElement !== el) el.value = tc(S[k]); }
  $('#dur').textContent = nf(S.b - S.a, 2) + ' s';
}
for (const [id, fn] of [['#ta', setA], ['#tb', setB]]) {
  const el = $(id);
  el.addEventListener('change', () => {
    const v = parseT(el.value); el.blur();
    if (S.dur && isFinite(v)) { fn(v); vid.currentTime = clamp(v, 0, S.dur); }
    syncRange();
  });
  el.addEventListener('keydown', e => { if (e.key === 'Enter') el.blur(); });
}
function paintTL() {
  if (!S.dur) return;
  sel.style.left = S.a / S.dur * 100 + '%'; sel.style.width = (S.b - S.a) / S.dur * 100 + '%';
  ph.style.left = vid.currentTime / S.dur * 100 + '%'; $('#tnow').textContent = tc(vid.currentTime);
}
let td = null;
tl.addEventListener('pointerdown', e => {
  if (!S.dur || e.button > 0) return;
  const r = tl.getBoundingClientRect(), x = e.clientX - r.left, xa = S.a / S.dur * r.width, xb = S.b / S.dur * r.width,
        da = Math.abs(x - xa), db = Math.abs(x - xb);
  let m = 'scrub';
  if (da <= 16 || db <= 16) m = da < db ? 'a' : db < da ? 'b' : (x <= xa ? 'a' : 'b');
  if (m !== 'scrub') vid.pause();
  td = {m, r}; tl.setPointerCapture(e.pointerId); tmove(e); e.preventDefault();
});
tl.addEventListener('pointermove', e => { if (td) tmove(e); });
const tEnd = () => { if (td) { td = null; rangeChanged(); } };
tl.addEventListener('pointerup', tEnd); tl.addEventListener('pointercancel', tEnd);
function tmove(e) {
  const {m, r} = td;
  let t = clamp((e.clientX - r.left) / r.width, 0, 1) * S.dur;
  if (m === 'a') { S.a = clamp(t, 0, Math.max(0, S.b - MIN)); t = S.a; }
  else if (m === 'b') { S.b = clamp(t, Math.min(S.dur, S.a + MIN), S.dur); t = S.b; }
  vid.currentTime = t; paintTL();
  if (m !== 'scrub') { syncRange(); summary(); }
}
addEventListener('keydown', e => {
  if (!S.dur || e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if ((tag === 'BUTTON' || tag === 'A') && (e.key === ' ' || e.key === 'Enter')) return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); toggle(); }
  else if (k === 'i') setA(); else if (k === 'o') setB(); else if (k === 'h' || k === 'v') flip(k);
  else if (k === 'arrowleft' || k === 'arrowright') { e.preventDefault(); step((k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30)); }
});
/* Clicked buttons give focus back, so Space keeps meaning play/pause. */
document.addEventListener('pointerup', e => {
  const b = e.target.closest?.('.gif-transport button,.gif-seg button');
  if (b && e.pointerType) setTimeout(() => b.blur(), 0);
});

/* ---------- filmstrip ---------- */
function seekTo(v, t) {
  return new Promise(res => {
    if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2) return res();
    let done = false;
    const fin = () => { if (done) return; done = true; v.removeEventListener('seeked', fin); clearTimeout(tm); res(); };
    const tm = setTimeout(fin, 4000); v.addEventListener('seeked', fin); v.currentTime = t;
  });
}
let sTok = 0;
async function buildStrip() {
  const tok = ++sTok, dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(tl.clientWidth * dpr), H = Math.round(tl.clientHeight * dpr);
  if (!W) return;
  strip.width = W; strip.height = H;
  const g = strip.getContext('2d');
  const m = Math.round(13 * dpr), fh = H - 2 * m, hw = 7 * dpr, hh = 5 * dpr, gap = 15 * dpr;
  g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(255,255,255,.22)';
  for (let x = gap / 2; x < W; x += gap) for (const y of [(m - hh) / 2, H - m + (m - hh) / 2]) {
    g.beginPath(); g.roundRect ? g.roundRect(x, y, hw, hh, 1.5 * dpr) : g.rect(x, y, hw, hh); g.fill();
  }
  if (!S.dur) return;
  if (tv.readyState < 1) await once(tv, 'loadedmetadata');
  const fw = Math.max(20 * dpr, fh * S.vw / S.vh), n = Math.ceil(W / fw);
  for (let i = 0; i < n; i++) {
    await seekTo(tv, clamp((i + .5) * fw / W * S.dur, 0, S.dur - 0.01));
    if (tok !== sTok) return;
    const dx = i * fw + dpr, dw = fw - 2 * dpr;
    g.setTransform(S.fh ? -1 : 1, 0, 0, S.fv ? -1 : 1, S.fh ? 2 * dx + dw : 0, S.fv ? 2 * m + fh : 0);
    try { g.drawImage(tv, dx, m, dw, fh); } catch (e) { return; } finally { g.setTransform(1, 0, 0, 1, 0, 0); }
  }
}

/* ---------- encoding ---------- */
/* The encoder script doubles as the worker. Workers can't start from file://,
   so the ping test fails there and encoding falls back to the page. */
const ENC_URL = document.querySelector('script[src*="gif-encoder"]')?.src || '';
(async () => {
  try {
    if (!ENC_URL) throw new Error('no encoder');
    const w = new Worker(ENC_URL), pong = new Promise(r => { w.onmessage = () => r(true); w.onerror = () => r(false); });
    w.postMessage({t: 'ping'});
    S.worker = await Promise.race([pong, new Promise(r => setTimeout(() => r(false), 3000))]);
    w.terminate();
  } catch (e) { S.worker = false; }
})();
function workerEnc(o, onp) {
  const wk = new Worker(ENC_URL);
  let inflight = 0, done = 0, broken = null, fin = null, fail = null;
  const waits = [];
  const wake = () => waits.splice(0).forEach(r => r());
  wk.onmessage = e => {
    const m = e.data;
    if (m.t === 'ack') { inflight--; onp(++done); const r = waits.shift(); r && r(); }
    else if (m.t === 'done') { wk.terminate(); fin && fin(m.bytes); }
  };
  wk.onerror = e => { e.preventDefault?.(); broken = new Error(e.message || 'encoding'); wk.terminate(); wake(); fail && fail(broken); };
  wk.postMessage({t: 'init', o});
  return {
    async add(d, delay) {
      while (inflight >= 4 && !broken) await new Promise(r => waits.push(r));
      if (broken) throw broken;
      inflight++; wk.postMessage({t: 'frame', buf: d.buffer, delay}, [d.buffer]);
    },
    finish() { return new Promise((res, rej) => { if (broken) return rej(broken); fin = res; fail = rej; wk.postMessage({t: 'end'}); }); },
    cancel() { broken = broken || new Error('cancelled'); wk.terminate(); wake(); }
  };
}
function inlineEnc(o, onp) {
  const core = self.makeCore(o);
  let i = 0;
  return {
    async add(d, delay) { core.frame(d, delay); onp(++i); await new Promise(r => setTimeout(r, 0)); },
    async finish() { return core.finish(); },
    cancel() {}
  };
}

let job = null, R = null;
function progress(i, n, label) { $('#bar').style.width = (n ? i / n * 100 : 0) + '%'; $('#ptxt').textContent = label || ('Frame ' + i + ' of ' + n); }
function busyUI(on) { $('#go').hidden = on; $('#busy').hidden = !on; if (on) $('#gerr').hidden = true; }
$('#go').addEventListener('click', generate);
$('#stop').addEventListener('click', stopJob);
function stopJob() { if (!job) return; job.cancel = true; job.enc?.cancel(); job = null; S.busy = false; busyUI(false); }
async function generate() {
  if (S.busy || !S.dur) return;
  vid.pause();
  const {step, n} = plan(), {w, h} = dims(), c = {...S.crop}, a = S.a, b = S.b, fr = S.fps, fh = S.fh, fv = S.fv;
  /* The frame is stored on the mirrored picture; read the matching source pixels. */
  const sx = fh ? S.vw - c.x - c.w : c.x, sy = fv ? S.vh - c.y - c.h : c.y;
  const my = {cancel: false, enc: null};
  job = my; S.busy = true; busyUI(true); progress(0, n, 'Preparing…');
  try {
    if (cap.readyState < 1) await once(cap, 'loadedmetadata');
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', {willReadFrequently: true});
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(fh ? -1 : 1, 0, 0, fv ? -1 : 1, fh ? w : 0, fv ? h : 0);
    const grab = async t => {
      await seekTo(cap, clamp(t, 0, S.dur - 0.001));
      ctx.drawImage(cap, sx, sy, c.w, c.h, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h).data;
    };
    let palette = null;
    if (S.pal === 'g') {
      /* One shared palette, built from a few frames spread over the clip. */
      progress(0, n, 'Analyzing colors…');
      const K = Math.min(n, w * h > 400000 ? 4 : 8), px = w * h * 4, buf = new Uint8ClampedArray(K * px);
      for (let k = 0; k < K; k++) {
        const d = await grab(a + Math.floor((k + .5) * n / K) * step);
        if (my.cancel) return;
        buf.set(d, k * px);
      }
      palette = self.gifenc.quantize(buf, S.colors);
    }
    const o = {w, h, colors: S.colors, palette, dither: S.dither, repeat: S.repeat};
    const enc = my.enc = (S.worker && ENC_URL ? workerEnc : inlineEnc)(o, i => { if (!my.cancel) progress(i, n); });
    for (let i = 0; i < n; i++) {
      const d = await grab(a + i * step);
      if (my.cancel) return;
      /* GIF delays are in 1/100 s: spread the rounding so the total stays exact. */
      await enc.add(d, (Math.round((i + 1) * 100 / fr) - Math.round(i * 100 / fr)) * 10);
    }
    progress(n, n, 'Finishing…');
    const out = await enc.finish();
    if (my.cancel) return;
    showResult(out, {w, h, n, a, b});
  } catch (err) {
    if (!my.cancel) {
      const g = $('#gerr');
      g.textContent = 'Making the GIF failed (' + (err?.message || 'unknown error') + '). Try a smaller width or a shorter clip.';
      g.hidden = false;
    }
  } finally {
    if (job === my) { job = null; S.busy = false; busyUI(false); }
  }
}
function clearResult() {
  if (R) { URL.revokeObjectURL(R.url); R = null; }
  $('#res').hidden = true; $('#gif').removeAttribute('src');
}
const pad = v => String(v).padStart(2, '0');
const stamp = t => { const cs = Math.round(t * 100); return Math.floor(cs / 6000) + 'm' + pad(Math.floor(cs % 6000 / 100)) + 's' + pad(cs % 100); };
function showResult(u8, inf) {
  clearResult();
  const blob = new Blob([u8], {type: 'image/gif'}), url = URL.createObjectURL(blob);
  const base = S.name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} ._-]+/gu, '_').trim() || 'video';
  R = {blob, url, name: base + '_' + stamp(inf.a) + '-' + stamp(inf.b) + '.gif'};
  $('#gif').src = url;
  $('#rmeta').textContent = inf.w + ' × ' + inf.h + ' px · ' + inf.n + ' frame' + (inf.n > 1 ? 's' : '') + ' · ' + fsize(blob.size);
  $('#res').hidden = false; $('#res').scrollIntoView({block: 'nearest', behavior: 'smooth'});
}

/* ---------- saving ---------- */
$('#save').addEventListener('click', () => {
  if (!R) return;
  const l = document.createElement('a');
  l.href = R.url; l.download = R.name;
  document.body.append(l); l.click(); l.remove();
});

/* ---------- boot ---------- */
fps.value = S.fps; $('#fpsv').textContent = S.fps;
$('#col').value = String(S.colors); $('#pal').value = S.pal; $('#dit').checked = S.dither; $('#loop').checked = S.loop;
syncSeg(); applyFlip(); setIcon(); buildStrip();
})();
