import test from 'node:test';
import assert from 'node:assert/strict';
import { nilaiRaport, normalisasiMingguan, ringkasanRaport } from '../src/report-core.js';

test('raport keeps workbook grade thresholds distinct from exam grades', () => {
  assert.equal(nilaiRaport(91), 'A');
  assert.equal(nilaiRaport(90), 'B');
  assert.equal(nilaiRaport(76), 'B');
  assert.equal(nilaiRaport(75), 'C');
  assert.equal(nilaiRaport(60), 'D');
  assert.equal(nilaiRaport(25), 'E');
  assert.equal(nilaiRaport(null), '');
});

test('weekly report validates week number, scores, absences and attitude', () => {
  const row = normalisasiMingguan({ minggu: 1, huruf_kosakata: 90, percakapan: 80, pendengaran: 70, pemahaman_bacaan: 60, absensi: 1, tanggung_jawab: 'B', patuh_peraturan: 'A', sopan_santun: 'C' });
  assert.equal(row.minggu, 1);
  assert.equal(row.tanggung_jawab, 'B');
  assert.throws(() => normalisasiMingguan({ minggu: 12 }), /W01 sampai W11/);
  assert.throws(() => normalisasiMingguan({ minggu: 1, huruf_kosakata: 101 }), /tidak valid/);
  assert.throws(() => normalisasiMingguan({ minggu: 1, tanggung_jawab: 'F' }), /harus A, B, C, D, atau E/);
});

test('report summary calculates per-subject averages and keeps missing weeks empty', () => {
  const result = ringkasanRaport([
    { minggu: 1, huruf_kosakata: 90, percakapan: 80, pendengaran: 70, pemahaman_bacaan: 60 },
    { minggu: 2, huruf_kosakata: 100, percakapan: 90, pendengaran: 80, pemahaman_bacaan: 70 }
  ]);
  assert.equal(result.weeks_filled, 2);
  assert.equal(result.averages.huruf_kosakata.average, 95);
  assert.equal(result.averages.huruf_kosakata.grade, 'A');
  assert.equal(result.weeks[2], null);
  assert.throws(() => ringkasanRaport([{ minggu: 1 }, { minggu: 1 }]), /duplikat/);
});

test('report identity validates date order and normalizes optional fields', async () => {
  const { normalisasiIdentitas } = await import('../src/report-core.js');
  assert.deepEqual(normalisasiIdentitas({
    periode_mulai: '2026-07-06', periode_selesai: '2026-11-06',
    wali_kelas: '  YMG  ', level_percakapan: 'A1-6'
  }), {
    periode_mulai: '2026-07-06', periode_selesai: '2026-11-06',
    wali_kelas: 'YMG', level_percakapan: 'A1-6', komentar_percakapan: null
  });
  assert.throws(() => normalisasiIdentitas({
    periode_mulai: '2026-11-06', periode_selesai: '2026-07-06'
  }), /tidak boleh sebelum/i);
  assert.throws(() => normalisasiIdentitas({ periode_mulai: '2026-02-31' }), /tanggal yang valid/i);
});

test('weekly report preserves teacher notes and blank weekly scores', () => {
  const row = normalisasiMingguan({ minggu: 1, catatan: 'Perlu latihan kaiwa' });
  assert.equal(row.catatan, 'Perlu latihan kaiwa');
  assert.equal(row.huruf_kosakata, null);
});
