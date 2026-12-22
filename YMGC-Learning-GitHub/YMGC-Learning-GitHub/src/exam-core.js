/** Core penilaian ujian; kunci jawaban wajib berasal dari database server. */
export function nilaiUjian(jawaban, daftarSoal, daftarKunci) {
  if (!Array.isArray(jawaban) || !jawaban.length) {
    throw new Error('Rincian jawaban tidak ditemukan.');
  }
  const soalById = new Map();
  for (const soal of daftarSoal || []) {
    const id = String(soal.id ?? '').trim();
    if (!id) continue;
    if (soalById.has(id)) throw new Error(`ID soal ganda: ${id}.`);
    soalById.set(id, soal);
  }
  const kunciById = new Map((daftarKunci || []).map(x => [
    String(x.soal_id ?? '').trim(), String(x.jawaban ?? '').trim().toUpperCase()
  ]));
  if (jawaban.length !== soalById.size) {
    throw new Error('Jumlah jawaban tidak sesuai dengan jumlah soal ujian.');
  }
  const seen = new Set();
  const kategori = new Map();
  let benar = 0;
  for (const item of jawaban) {
    const id = String(item?.id ?? '').trim();
    if (!id || seen.has(id)) throw new Error('ID soal kosong atau duplikat.');
    seen.add(id);
    const soal = soalById.get(id);
    const key = kunciById.get(id);
    if (!soal || !key || !['A','B','C','D'].includes(key)) {
      throw new Error(`Soal atau kunci jawaban ${id} tidak valid.`);
    }
    const nama = String(soal.kategori || 'Tanpa kategori').trim();
    if (!kategori.has(nama)) kategori.set(nama, { kategori: nama, jumlah_soal: 0, benar: 0, salah: 0, nilai: 0 });
    const stat = kategori.get(nama);
    stat.jumlah_soal++;
    if (String(item.jawaban || '').trim().toUpperCase() === key) {
      benar++;
      stat.benar++;
    } else stat.salah++;
  }
  const total = jawaban.length;
  const salah = total - benar;
  const nilai = Math.round(benar / total * 100);
  for (const stat of kategori.values()) stat.nilai = Math.round(stat.benar / stat.jumlah_soal * 100);
  const grade = nilai >= 90 ? 'A' : nilai >= 80 ? 'B' : nilai >= 70 ? 'C' : nilai >= 60 ? 'D' : 'E';
  return { benar, salah, nilai, grade, status: nilai >= 70 ? 'LULUS' : 'REMEDIAL', tanggal_retest: nilai < 70 ? new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString() : null, kategori: [...kategori.values()] };
}
