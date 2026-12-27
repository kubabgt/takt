// Model utworu bez Web Audio: skale, rozkład zdarzeń w czasie, linki i zapis WAV.

export const DRUMS = ['Stopa', 'Werbel', 'Klaśnięcie', 'Hi-hat', 'Hi-hat otwarty', 'Tom'];
export const PARTS = [...DRUMS, 'Bas', 'Melodia'];
export const BASS_ROWS = 8, LEAD_ROWS = 10, STEPS = 16, PATS = 4, MAX_ORDER = 32;
export const ROOTS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'H'];
export const SCALES = {
  molowa: [0, 2, 3, 5, 7, 8, 10], durowa: [0, 2, 4, 5, 7, 9, 11], dorycka: [0, 2, 3, 5, 7, 9, 10],
  'pentatonika molowa': [0, 3, 5, 7, 10], 'pentatonika durowa': [0, 2, 4, 7, 9],
};
export const SCALE_NAMES = Object.keys(SCALES);
export const LEADS = ['Szarpnięcie', 'Organy', 'Dzwon'];

export const midi = (song, degree, octave) => { const s = SCALES[SCALE_NAMES[song.scale]]; return 12 * (octave + 1 + Math.floor(degree / s.length)) + song.root + s[degree % s.length]; };
export const freq = m => 440 * 2 ** ((m - 69) / 12);
export const noteName = m => ROOTS[m % 12] + (Math.floor(m / 12) - 1);

export const emptyPattern = () => ({ d: DRUMS.map(() => Array(STEPS).fill(0)), b: Array(STEPS).fill(-1), m: Array(STEPS).fill(0) });
export const emptySong = () => ({ bpm: 120, swing: 0, root: 9, scale: 0, lead: 0, cut: 70, delay: 25, verb: 20, vol: Array(8).fill(80), mute: Array(8).fill(false), order: [0], pats: Array.from({ length: PATS }, emptyPattern) });

export const stepLen = song => 60 / song.bpm / 4;
/** Opóźnienie parzystych szesnastek: 100% swingu przesuwa je o jedną trzecią kroku. */
export const swingAt = (song, step) => step % 2 ? stepLen(song) * song.swing / 300 : 0;

/** Dźwięki jednego kroku. Akcent = 2. Powtórzona nuta basu wydłuża poprzednią. */
export function eventsAt(song, pat, step) {
  const p = song.pats[pat], out = [], len = stepLen(song);
  p.d.forEach((row, i) => { if (row[step] && !song.mute[i]) out.push({ part: i, vel: row[step] === 2 ? 1 : 0.62 }); });
  const b = p.b[step];
  if (b >= 0 && !song.mute[6] && (step === 0 || p.b[step - 1] !== b)) {
    let n = 1; while (step + n < STEPS && p.b[step + n] === b) n++;
    out.push({ part: 6, vel: 0.8, freq: freq(midi(song, b, 1)), dur: len * n * 0.95 });
  }
  if (p.m[step] && !song.mute[7]) for (let r = 0; r < LEAD_ROWS; r++) if (p.m[step] >> r & 1) out.push({ part: 7, vel: 0.6, freq: freq(midi(song, r, 4)), dur: len * 1.8 });
  return out;
}

export function timeline(song) {
  const out = [], len = stepLen(song);
  song.order.forEach((pat, bar) => { for (let s = 0; s < STEPS; s++) for (const e of eventsAt(song, pat, s)) out.push({ ...e, t: (bar * STEPS + s) * len + swingAt(song, s) }); });
  return { events: out, length: song.order.length * STEPS * len };
}

/* ---------- link ---------- */
export function encode(song) {
  const p = song.pats.map(p => [p.d.map(r => parseInt(r.join(''), 3).toString(36)).join('.'), p.b.map(v => (v + 1).toString(36)).join(''), p.m.map(v => v.toString(36)).join('.')].join('~'));
  return [1, song.bpm, song.swing, song.root, song.scale, song.lead, song.cut, song.delay, song.verb, song.vol.join('.'), song.mute.map(Number).join(''), song.order.join(''), ...p].join('_');
}
export function decode(str) {
  const f = str.split('_');
  if (f[0] !== '1' || f.length !== 12 + PATS) throw new Error('Nieznany format');
  const int = (v, lo, hi, base = 10) => { const n = parseInt(v, base); if (!(n >= lo && n <= hi)) throw new Error('Wartość poza zakresem'); return n; };
  const list = (a, n) => { if (a.length !== n) throw new Error('Zła długość'); return a; };
  const order = [...f[11]].map(v => int(v, 0, PATS - 1));
  if (!order.length || order.length > MAX_ORDER) throw new Error('Zły układ');
  return {
    bpm: int(f[1], 60, 200), swing: int(f[2], 0, 100), root: int(f[3], 0, 11), scale: int(f[4], 0, SCALE_NAMES.length - 1), lead: int(f[5], 0, LEADS.length - 1),
    cut: int(f[6], 0, 100), delay: int(f[7], 0, 100), verb: int(f[8], 0, 100),
    vol: list(f[9].split('.'), 8).map(v => int(v, 0, 100)), mute: list([...f[10]], 8).map(v => v === '1'), order,
    pats: f.slice(12).map(p => {
      const [d, b, m] = p.split('~');
      return {
        d: list(d.split('.'), DRUMS.length).map(r => [...int(r, 0, 3 ** STEPS - 1, 36).toString(3).padStart(STEPS, '0')].map(Number)),
        b: list([...b], STEPS).map(v => int(v, 0, BASS_ROWS, 36) - 1),
        m: list(m.split('.'), STEPS).map(v => int(v, 0, 2 ** LEAD_ROWS - 1, 36)),
      };
    }),
  };
}

/* ---------- WAV 16 bit ---------- */
export function wav(channels, rate) {
  const n = channels[0].length, c = channels.length, buf = new ArrayBuffer(44 + n * c * 2), v = new DataView(buf);
  const text = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + n * c * 2, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, n * c * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (const ch of channels) { const s = Math.max(-1, Math.min(1, ch[i])); v.setInt16(o, s < 0 ? s * 32768 : s * 32767, true); o += 2; }
  return buf;
}

/* ---------- gotowe utwory ---------- */
const drum = s => [...s.replace(/ /g, '')].map(c => ({ x: 1, X: 2 }[c] ?? 0));
const pat = (d, b, m) => ({ d: DRUMS.map((_, i) => drum(d[i] ?? '................')), b: [...b.replace(/ /g, '')].map(c => c === '.' ? -1 : +c), m: m.split(' ').map(s => s === '.' ? 0 : [...s].reduce((a, c) => a | 1 << +c, 0)) });
const make = (over, pats) => ({ ...emptySong(), ...over, pats: Array.from({ length: PATS }, (_, i) => pats[i] ?? emptyPattern()) });
export const PRESETS = {
  'Nocna trasa': make({ bpm: 108, swing: 0, root: 9, scale: 0, lead: 0, cut: 62, delay: 45, verb: 30, order: [0, 0, 1, 1, 2, 2, 1, 3] }, [
    pat(['X...x...X...x...', '....X.......X...', , 'x.x.x.x.x.x.x.x.'], '0.00.00.0.00.00.', '0 . 4 . 2 . 4 . 7 . 4 . 2 . 4 .'),
    pat(['X...x...X...x...', '....X.......X...', , 'x.x.x.x.x.x.x.x.', '..............x.'], '5.55.55.6.66.66.', '5 . 7 . 2 . 7 . 6 . 8 . 3 . 8 .'),
    pat(['X...x...X...x...', '....X.......X...', '............x...', 'xxx.xxx.xxx.xxx.'], '3.33.33.4.44.44.', '3 . 5 . 7 . 5 . 4 . 6 . 8 . 6 .'),
    pat(['X.......X.......', '....X.......X.XX', , 'x...x...x...x...', , '..........x.x.xx'], '0000000000000000', '024 . . . . . . . 247 . . . . . . .')]),
  'Piwnica': make({ bpm: 128, root: 5, scale: 0, lead: 2, cut: 48, delay: 35, verb: 25, order: [0, 0, 0, 1, 2, 2, 2, 1] }, [
    pat(['X...X...X...X...', , '....x.......x...', , '..x...x...x...x.'], '..0...0...0...0.', '. . . 024 . . . . . . 024 . . . . .'),
    pat(['X...X...X...X.xx', , '....x.......x..x', 'xxxxxxxxxxxxxxxx', '..x...x...x...x.'], '..0...0...2...6.', '. . . 024 . . . . . . 135 . . . . .'),
    pat(['X...X...X...X...', '.......x..x.....', '....x.......x...', 'xXx.xXx.xXx.xXx.', '..x...x...x...x.'], '..00..0...00..3.', '. . . 357 . . 357 . . . 024 . . 024 . .')]),
  'Deszcz za oknem': make({ bpm: 76, swing: 70, root: 2, scale: 2, lead: 1, cut: 42, delay: 20, verb: 50, order: [0, 1, 0, 1, 2, 1] }, [
    pat(['X......x..x.....', '....X.......X...', , 'x.x.x.x.x.x.x.x.'], '00000...4444....', '0246 . . . . . . . . . . 0246 . . . .'),
    pat(['X......x..x....x', '....X.......X..x', , 'x.x.x.x.x.xxx.x.'], '33333...4444..5.', '3579 . . . . . . . 1346 . . . . . 6 7'),
    pat(['X.........x.....', '....X.......X...', , 'x...x...x...x...', '..............x.'], '55555...4444....', '5 . 7 . 9 . 7 . 4 . 6 . 8 . 6 .')]),
  'Pusty': emptySong(),
};
