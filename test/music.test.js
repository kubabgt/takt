import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, STEPS, decode, emptySong, encode, eventsAt, freq, midi, noteName, stepLen, timeline, wav } from '../js/music.js';

test('wysokości dźwięków', () => {
  assert.equal(freq(69), 440); const s = emptySong();
  assert.equal(noteName(midi(s, 0, 4)), 'A4'); assert.equal(noteName(midi(s, 7, 4)), 'A5'); assert.equal(noteName(midi(s, 2, 4)), 'C5');
});
test('każdy utwór przeżywa zapis do linku', () => { for (const s of Object.values(PRESETS)) { const c = encode(s); assert.match(c, /^[\w.~]+$/); assert.deepEqual(decode(c), s); } });
test('presety mają pełne wzorce', () => { for (const [n, s] of Object.entries(PRESETS)) for (const p of s.pats) { assert.equal(p.m.length, STEPS, n); assert.equal(p.b.length, STEPS, n); p.d.forEach(r => assert.equal(r.length, STEPS, n)); } });
test('zepsute linki są odrzucane', () => {
  const ok = encode(emptySong());
  for (const bad of ['', 'abc', ok.replace('1_120', '1_9999'), ok.replace('1_120', '2_120'), ok.slice(0, -4), ok + '_x']) assert.throws(() => decode(bad), bad);
});
test('powtórzony bas łączy się w jedną długą nutę', () => {
  const s = emptySong(); s.pats[0].b.fill(2, 4, 8);
  assert.equal(eventsAt(s, 0, 4).length, 1); assert.equal(eventsAt(s, 0, 5).length, 0);
  assert.ok(Math.abs(eventsAt(s, 0, 4)[0].dur - stepLen(s) * 4 * 0.95) < 1e-9);
});
test('swing opóźnia tylko nieparzyste kroki, wyciszenie działa', () => {
  const s = emptySong(); s.swing = 100; s.pats[0].d[3].fill(1);
  const t = timeline(s).events.map(e => e.t / stepLen(s));
  assert.ok(Math.abs(t[1] - 4 / 3) < 1e-9 && Math.abs(t[2] - 2) < 1e-9);
  s.mute[3] = true; assert.equal(timeline(s).events.length, 0);
});
test('nagłówek WAV', () => {
  const v = new DataView(wav([new Float32Array([0, 1, -2]), new Float32Array(3)], 44100));
  assert.equal(v.byteLength, 44 + 12); assert.equal(v.getUint32(24, true), 44100); assert.equal(v.getUint32(40, true), 12);
  assert.equal(v.getInt16(48, true), 32767); assert.equal(v.getInt16(52, true), -32768);
});
