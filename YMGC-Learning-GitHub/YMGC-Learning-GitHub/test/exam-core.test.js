import test from 'node:test';
import assert from 'node:assert/strict';
import { nilaiUjian } from '../src/exam-core.js';

const soal = [
  { id: '1', kategori: 'MOJI' },
  { id: '2', kategori: 'BUNPOU' },
  { id: '3', kategori: 'MOJI' },
  { id: '4', kategori: 'DOKKAI' }
];
const kunci = [
  { soal_id: '1', jawaban: 'A' }, { soal_id: '2', jawaban: 'B' },
  { soal_id: '3', jawaban: 'C' }, { soal_id: '4', jawaban: 'D' }
];

test('scoring follows legacy grade, pass and category rules', () => {
  const result = nilaiUjian([
    { id: '1', jawaban: 'a' }, { id: '2', jawaban: 'B' },
    { id: '3', jawaban: 'X' }, { id: '4', jawaban: 'D' }
  ], soal, kunci);
  assert.deepEqual([result.benar, result.salah, result.nilai, result.grade, result.status], [3, 1, 75, 'C', 'LULUS']);
  assert.equal(result.kategori.find(x => x.kategori === 'MOJI').jumlah_soal, 2);
});

test('score below 70 is remedial with 48-hour retest', () => {
  const before = Date.now();
  const result = nilaiUjian(soal.map(x => ({ id: x.id, jawaban: '' })), soal, kunci);
  const retest = new Date(result.tanggal_retest).getTime();
  assert.equal(result.status, 'REMEDIAL');
  assert.equal(result.grade, 'E');
  assert.ok(retest >= before + 48 * 60 * 60 * 1000);
});

test('rejects duplicate IDs, missing questions and missing keys', () => {
  assert.throws(() => nilaiUjian([{ id: '1' }, { id: '1' }, { id: '3' }, { id: '4' }], soal, kunci), /duplikat/i);
  assert.throws(() => nilaiUjian([{ id: '1' }], soal, kunci), /jumlah jawaban/i);
  assert.throws(() => nilaiUjian(soal.map(x => ({ id: x.id })), soal, kunci.slice(0, 3)), /kunci/i);
});
