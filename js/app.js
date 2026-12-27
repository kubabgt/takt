import { BASS_ROWS, DRUMS, LEADS, LEAD_ROWS, MAX_ORDER, PARTS, PATS, PRESETS, ROOTS, SCALE_NAMES, STEPS, decode, encode, eventsAt, midi, noteName, stepLen, swingAt, timeline, wav } from './music.js';
import { Synth } from './synth.js';

const $ = id => document.getElementById(id), ABC = 'ABCD';
const store = { get(k) { try { return localStorage.getItem('takt.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('takt.' + k, v); } catch { /* tryb prywatny */ } } };
let song, cur = 0, undo = [], ctx, synth, playing = false, next = 0, pos = { bar: 0, step: 0 }, queue = [], shown = null, timer;

function toast(t) { $('toast').textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => ($('toast').textContent = ''), 2600); }
const keep = () => { undo.push(encode(song)); if (undo.length > 200) undo.shift(); $('undo').disabled = false; };
function changed() { store.set('song', encode(song)); synth?.update(song); }

/* ---------- siatki ---------- */
const val = (part, row, s) => { const p = song.pats[cur]; return part === 'd' ? p.d[row][s] : part === 'b' ? +(p.b[s] === row) : p.m[s] >> row & 1; };
function put(part, row, s, v) {
  const p = song.pats[cur];
  if (part === 'd') p.d[row][s] = v; else if (part === 'b') { if (v) p.b[s] = row; else if (p.b[s] === row) p.b[s] = -1; } else p.m[s] = v ? p.m[s] | 1 << row : p.m[s] & ~(1 << row);
}
function build(id, part, rows, label) {
  const order = Array.from({ length: rows }, (_, i) => part === 'd' ? i : rows - 1 - i);
  $(id).innerHTML = order.map((r, k) => `<div class="row"><span data-lab="${r}">${label(r)}</span>${Array.from({ length: STEPS }, (_, s) => `<button class="c${s % 4 === 0 ? ' q' : ''}" data-p="${part}" data-r="${r}" data-s="${s}" tabindex="${k || s ? -1 : 0}"></button>`).join('')}</div>`).join('');
}
const degName = (r, oct) => noteName(midi(song, r, oct));
build('drums', 'd', DRUMS.length, r => DRUMS[r]); build('bass', 'b', BASS_ROWS, () => ''); build('lead', 'm', LEAD_ROWS, () => '');
const cells = [...document.querySelectorAll('.c')].map(el => ({ el, p: el.dataset.p, r: +el.dataset.r, s: +el.dataset.s }));
const byEl = new Map(cells.map(c => [c.el, c]));

function paint() {
  for (const c of cells) {
    const v = val(c.p, c.r, c.s), l = c.el.classList; l.toggle('v1', v === 1); l.toggle('v2', v === 2);
    l.toggle('tie', c.p === 'b' && !!v && c.s > 0 && !!val('b', c.r, c.s - 1));
    c.el.setAttribute('aria-pressed', !!v);
    c.el.setAttribute('aria-label', `${c.p === 'd' ? DRUMS[c.r] : degName(c.r, c.p === 'b' ? 1 : 4)}, krok ${c.s + 1}${v === 2 ? ', akcent' : ''}`);
  }
}
function labels() { for (const [id, o] of [['bass', 1], ['lead', 4]]) $(id).querySelectorAll('[data-lab]').forEach(e => (e.textContent = degName(+e.dataset.lab, o))); }

let brush = null;
const preview = c => { if (playing) return; wake(); synth.play(c.p === 'd' ? { part: c.r, vel: val('d', c.r, c.s) === 2 ? 1 : 0.62 } : { part: c.p === 'b' ? 6 : 7, vel: 0.7, freq: 440 * 2 ** ((midi(song, c.r, c.p === 'b' ? 1 : 4) - 69) / 12), dur: 0.22 }, ctx.currentTime + 0.01); };
function hit(c, v) { put(c.p, c.r, c.s, v); paint(); changed(); if (v) preview(c); }
document.querySelector('main').addEventListener('pointerdown', e => {
  const c = byEl.get(e.target); if (!c || e.button) return;
  keep(); const v = val(c.p, c.r, c.s), n = c.p === 'd' ? (v + 1) % 3 : +!v; brush = { p: c.p, v: n, x: e.clientX, y: e.clientY }; hit(c, n);
});
addEventListener('pointermove', e => {
  if (!brush) return;
  // Szybki ruch przeskakuje pola, więc sprawdzamy całą drogę wskaźnika.
  const dx = e.clientX - brush.x, dy = e.clientY - brush.y, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 8));
  for (let i = 1; i <= n; i++) {
    const c = byEl.get(document.elementFromPoint(brush.x + dx * i / n, brush.y + dy * i / n));
    if (c && c.p === brush.p && val(c.p, c.r, c.s) !== brush.v) hit(c, brush.v);
  }
  brush.x = e.clientX; brush.y = e.clientY;
});
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => (brush = null));
document.querySelector('main').addEventListener('keydown', e => {
  const c = byEl.get(e.target); if (!c) return;
  if (e.key === 'Enter') { e.preventDefault(); keep(); const v = val(c.p, c.r, c.s); hit(c, c.p === 'd' ? (v + 1) % 3 : +!v); }
  const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -STEPS, ArrowDown: STEPS }[e.key]; if (!d) return;
  e.preventDefault(); const t = cells[cells.indexOf(c) + d]; if (t?.p === c.p) { c.el.tabIndex = -1; t.el.tabIndex = 0; t.el.focus(); }
});

/* ---------- odtwarzanie ---------- */
function wake() { ctx ??= new AudioContext({ latencyHint: 'interactive' }); synth ??= new Synth(ctx, song); if (ctx.state === 'suspended') ctx.resume(); }
function toggle() {
  if (playing) { playing = false; clearInterval(timer); queue = []; ctx.close(); ctx = synth = null; mark(null); }
  else { wake(); playing = true; pos = { bar: 0, step: 0 }; next = ctx.currentTime + 0.08; timer = setInterval(schedule, 25); schedule(); requestAnimationFrame(follow); }
  $('play').textContent = playing ? 'Zatrzymaj' : 'Graj'; $('play').classList.toggle('on', playing);
}
function schedule() {
  // W ukrytej karcie zegar tyka raz na sekundę, więc planujemy z większym zapasem.
  const ahead = document.hidden ? 1.6 : 0.12;
  if (next < ctx.currentTime - 0.2) next = ctx.currentTime + 0.05;
  while (next < ctx.currentTime + ahead) {
    if (pos.bar >= song.order.length) pos.bar = 0;
    const pat = $('loop').checked ? cur : song.order[pos.bar], t = next + swingAt(song, pos.step);
    for (const e of eventsAt(song, pat, pos.step)) synth.play(e, t);
    queue.push({ t, pat, bar: pos.bar, step: pos.step }); next += stepLen(song);
    if (++pos.step === STEPS) { pos.step = 0; if (!$('loop').checked) pos.bar = (pos.bar + 1) % song.order.length; }
  }
}
function follow() {
  if (!playing) return; requestAnimationFrame(follow);
  let now = null; while (queue.length && queue[0].t <= ctx.currentTime) now = queue.shift();
  if (now) mark(now);
}
function mark(m) {
  const step = m && m.pat === cur ? m.step : -1;
  if (step !== shown) { shown = step; for (const c of cells) c.el.classList.toggle('at', c.s === step); }
  $('order').querySelectorAll('[data-o]').forEach(b => b.classList.toggle('now', !!m && !$('loop').checked && +b.dataset.o === m.bar));
}

/* ---------- układ, mikser, nagłówek ---------- */
function arrange() {
  $('pats').innerHTML = [...ABC].map((l, i) => `<button data-i="${i}" aria-pressed="${i === cur}">${l}</button>`).join('') + '<button data-copy>Kopiuj do…</button>';
  $('order').innerHTML = song.order.map((p, i) => `<button data-o="${i}" title="Kliknij, żeby zmienić wzorzec" aria-label="Takt ${i + 1}: wzorzec ${ABC[p]}">${ABC[p]}</button>`).join('') + `<button class="ed" data-add aria-label="Dodaj takt" ${song.order.length >= MAX_ORDER ? 'disabled' : ''}>+</button><button class="ed" data-del aria-label="Usuń ostatni takt" ${song.order.length < 2 ? 'disabled' : ''}>−</button>`;
}
let copying = false;
$('pats').onclick = e => {
  const b = e.target; if ('copy' in b.dataset) { copying = !copying; b.textContent = copying ? 'Wskaż cel' : 'Kopiuj do…'; return; }
  if (!b.dataset.i) return; const i = +b.dataset.i;
  if (copying) { copying = false; if (i !== cur) { keep(); song.pats[i] = structuredClone(song.pats[cur]); changed(); toast(`Wzorzec ${ABC[cur]} skopiowany do ${ABC[i]}`); } }
  cur = i; arrange(); paint();
};
$('order').onclick = e => {
  const d = e.target.dataset; if (!('o' in d || 'add' in d || 'del' in d)) return; keep();
  if ('o' in d) song.order[+d.o] = (song.order[+d.o] + 1) % PATS; else if ('add' in d) song.order.push(cur); else song.order.pop();
  arrange(); changed();
};
const FX = [['cut', 'Filtr basu', 100], ['delay', 'Echo', 100], ['verb', 'Pogłos', 100], ['swing', 'Swing', 100]];
function mixer() {
  $('faders').innerHTML = PARTS.map((n, i) => `<div class="f"><label for="v${i}">${n}</label><input id="v${i}" type="range" min="0" max="100" value="${song.vol[i]}" data-v="${i}"><button data-m="${i}" aria-pressed="${song.mute[i]}" aria-label="Wycisz: ${n}">${song.mute[i] ? 'Wyciszony' : 'Wycisz'}</button></div>`).join('');
  $('fx').innerHTML = FX.map(([k, n, m]) => `<div class="f"><label for="${k}">${n}</label><input id="${k}" type="range" min="0" max="${m}" value="${song[k]}" data-k="${k}"><output>${song[k]}%</output></div>`).join('')
    + `<div class="f"><label for="leadSel">Barwa melodii</label><select id="leadSel">${LEADS.map((l, i) => `<option value="${i}" ${i === song.lead ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
}
const mix = document.querySelector('.mixer');
mix.addEventListener('pointerdown', e => { if (e.target.type === 'range') keep(); });
mix.addEventListener('input', e => {
  const { v, k } = e.target.dataset;
  if (v) song.vol[v] = +e.target.value; else if (k) { song[k] = +e.target.value; e.target.nextElementSibling.textContent = e.target.value + '%'; } else if (e.target.id === 'leadSel') song.lead = +e.target.value;
  changed();
});
mix.addEventListener('click', e => { const { m } = e.target.dataset; if (m === undefined) return; keep(); song.mute[m] = !song.mute[m]; e.target.setAttribute('aria-pressed', song.mute[m]); e.target.textContent = song.mute[m] ? 'Wyciszony' : 'Wycisz'; changed(); });

function show() { $('bpm').value = song.bpm; $('root').value = song.root; $('scale').value = song.scale; arrange(); mixer(); labels(); paint(); $('undo').disabled = !undo.length; }
$('preset').innerHTML = '<option value="">wybierz</option>' + Object.keys(PRESETS).map(p => `<option>${p}</option>`).join('');
$('root').innerHTML = ROOTS.map((r, i) => `<option value="${i}">${r}</option>`).join('');
$('scale').innerHTML = SCALE_NAMES.map((r, i) => `<option value="${i}">${r}</option>`).join('');
$('preset').onchange = e => { const p = PRESETS[e.target.value]; if (!p) return; keep(); song = structuredClone(p); cur = 0; pos = { bar: 0, step: pos.step }; show(); changed(); };
$('bpm').onchange = e => { keep(); song.bpm = Math.min(200, Math.max(60, Math.round(+e.target.value) || 120)); e.target.value = song.bpm; changed(); };
for (const k of ['root', 'scale']) $(k).onchange = e => { keep(); song[k] = +e.target.value; labels(); paint(); changed(); };
$('undo').onclick = () => { if (undo.length) { song = decode(undo.pop()); show(); changed(); } };
$('play').onclick = toggle;
$('share').onclick = async () => { const url = `${location.origin}${location.pathname}#s=${encode(song)}`; try { await navigator.clipboard.writeText(url); toast('Link do utworu skopiowany'); } catch { prompt('Skopiuj link do utworu:', url); } };
export async function render(s) {
  const { events, length } = timeline(s), off = new OfflineAudioContext(2, Math.ceil((length + 2.5) * 44100), 44100), sy = new Synth(off, s);
  for (const e of events) sy.play(e, e.t + 0.01);
  return off.startRendering();
}
$('wav').onclick = async () => {
  if (!timeline(song).events.length) return toast('Utwór jest pusty');
  $('wav').disabled = true; $('wav').textContent = 'Zapisuję…';
  try {
    const b = await render(song), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([wav([b.getChannelData(0), b.getChannelData(1)], 44100)], { type: 'audio/wav' }));
    a.download = 'takt.wav'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); toast('Plik takt.wav jest gotowy');
  } catch { toast('Nie udało się zapisać pliku'); }
  $('wav').disabled = false; $('wav').textContent = 'Pobierz WAV';
};
addEventListener('keydown', e => {
  if (e.key === ' ' && !/SELECT|INPUT/.test(e.target.tagName) && (e.target.tagName !== 'BUTTON' || byEl.has(e.target))) { e.preventDefault(); toggle(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $('undo').click(); }
});

const link = location.hash.startsWith('#s=') ? location.hash.slice(3) : null;
try { song = decode(link ?? store.get('song') ?? ''); } catch { song = structuredClone(PRESETS['Nocna trasa']); if (link) toast('Ten link jest uszkodzony'); }
if (link) history.replaceState(null, '', location.pathname);
show();
