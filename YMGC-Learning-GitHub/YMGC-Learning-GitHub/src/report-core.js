const WEEK_COUNT = 11;
const SUBJECTS = ['huruf_kosakata', 'percakapan', 'pendengaran', 'pemahaman_bacaan'];
const ATTITUDES = ['tanggung_jawab', 'patuh_peraturan', 'sopan_santun'];

export function nilaiRaport(nilai) {
  if (nilai === null || nilai === undefined || nilai === '') return '';
  const n = Number(nilai);
  if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error('Nilai raport harus antara 0 dan 100.');
  // Ambang mengikuti rumus pada workbook sumber, bukan grade ujian online.
  if (n > 90) return 'A';
  if (n > 75) return 'B';
  if (n > 60) return 'C';
  if (n > 25) return 'D';
  return 'E';
}

export function normalisasiMingguan(input) {
  if (!input || typeof input !== 'object') throw new Error('Data minggu raport tidak valid.');
  const minggu = Number(input.minggu);
  if (!Number.isInteger(minggu) || minggu < 1 || minggu > WEEK_COUNT) throw new Error('Minggu harus W01 sampai W11.');
  const row = { minggu };
  for (const key of SUBJECTS) row[key] = nilaiAngka(input[key], key, { nullable: true });
  row.absensi = nilaiAngka(input.absensi, 'absensi', { max: 366, integer: true, nullable: true });
  row.catatan = String(input.catatan ?? '').trim().slice(0, 2000);
  for (const key of ATTITUDES) {
    const value = input[key] == null || input[key] === '' ? null : String(input[key]).trim().toUpperCase();
    if (value !== null && !['A', 'B', 'C', 'D', 'E'].includes(value)) throw new Error(`Penilaian ${key} harus A, B, C, D, atau E.`);
    row[key] = value;
  }
  return row;
}

function nilaiAngka(value, label, options = {}) {
  if ((value === null || value === undefined || value === '') && options.nullable) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > (options.max ?? 100) || (options.integer && !Number.isInteger(n))) {
    throw new Error(`${label} tidak valid.`);
  }
  return n;
}

export function ringkasanRaport(rows = []) {
  const byWeek = new Map();
  for (const raw of rows) {
    const row = normalisasiMingguan(raw);
    if (byWeek.has(row.minggu)) throw new Error(`Data W${String(row.minggu).padStart(2, '0')} duplikat.`);
    byWeek.set(row.minggu, row);
  }
  const weeks = Array.from({ length: WEEK_COUNT }, (_, i) => byWeek.get(i + 1) || null);
  const averages = Object.fromEntries(SUBJECTS.map(key => {
    const values = weeks.map(w => w?.[key]).filter(v => v !== null && v !== undefined && v !== '');
    const avg = values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
    return [key, { average: avg, grade: nilaiRaport(avg) }];
  }));
  return { weeks, averages, weeks_filled: byWeek.size };
}

export function normalisasiIdentitas(input = {}) {
  if (!input || typeof input !== 'object') throw new Error('Identitas raport tidak valid.');
  const date = (value, label) => {
    if (value == null || value === '') return null;
    const text = String(value).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error(`${label} harus menggunakan format YYYY-MM-DD.`);
    const parsed = new Date(`${text}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text) throw new Error(`${label} bukan tanggal yang valid.`);
    return text;
  };
  const mulai = date(input.periode_mulai, 'Periode mulai');
  const selesai = date(input.periode_selesai, 'Periode selesai');
  if (mulai && selesai && mulai > selesai) throw new Error('Periode selesai tidak boleh sebelum periode mulai.');
  return {
    periode_mulai: mulai,
    periode_selesai: selesai,
    wali_kelas: String(input.wali_kelas ?? '').trim().slice(0, 120) || null,
    level_percakapan: String(input.level_percakapan ?? '').trim().slice(0, 40) || null,
    komentar_percakapan: String(input.komentar_percakapan ?? '').trim().slice(0, 2000) || null
  };
}

export const REPORT_SUBJECTS = SUBJECTS;
export const REPORT_ATTITUDES = ATTITUDES;
