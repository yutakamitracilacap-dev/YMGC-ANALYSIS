# Status Migrasi YMGC Learning

Checkpoint kerja ini **belum merupakan migrasi lengkap dan belum siap deploy**.

## Yang sudah diperiksa/dikerjakan pada checkpoint ini
- Sumber Worker dan frontend diperiksa; JavaScript lolos `node --check`.
- Menambahkan header `User-Agent: ymgc-learning-migration/1.0` pada request PostgREST YMGC Learning dan Data Siswa.
- Menghapus blok route `POST /api/student/exams/start` yang terduplikasi; mempertahankan implementasi pertama.
- Memastikan pengambilan soal tetap berurutan (`bab.asc,id.asc`), tidak diacak.
- Menambahkan smoke test Worker untuk health, 404 API, dan penerusan aset.
- Seluruh smoke test lokal pada checkpoint ini lulus (3/3).

## Modul yang masih perlu dimigrasikan dan diuji end-to-end
- Menjawab soal, simpan jawaban berkala, navigasi soal, timer/deadline, submit otomatis.
- Penilaian, rincian nilai kategori, hasil, aturan lulus/remedial dan jeda remedial 48 jam.
- Dashboard admin/guru dan grafik/ringkasan.
- Antarmuka dan operasi lengkap Bank Soal.
- Flashcard siswa/admin dan progres belajar.
- Penempatan.
- Raport dengan mempertahankan format workbook sumber; VBA Excel tidak berjalan di Cloudflare Worker dan perlu direplikasi.
- Sinkronisasi dan validasi integrasi Data Siswa.

## Batasan pengujian
Tes pada checkpoint ini adalah smoke test lokal dengan binding tiruan. Belum menguji kredensial, Supabase Auth, tabel/RLS, Storage, maupun data produksi. Tidak ada deployment.

## Rahasia
`.dev.vars`, `.wrangler`, `node_modules`, dan `.git` sengaja tidak disertakan dalam paket kerja ini. Jangan masukkan secret ke frontend atau repositori. Jika kredensial pernah berada di ZIP sumber, rotasi key terkait sebelum deployment.

## Pekerjaan lanjutan (22 Desember 2026)
- Menambahkan inti penilaian server di `src/exam-core.js`: validasi ID unik, verifikasi kunci dari tabel `soal_kunci`, nilai, grade A–E, status lulus/remedial, jeda 48 jam, dan rincian per kategori.
- Menambahkan API simpan jawaban sementara `PATCH /api/student/exams/answer` dan kirim hasil `POST /api/student/exams/submit`.
- Menambahkan pemeriksaan riwayat saat memulai ujian: tidak dapat mengulang ujian yang sudah lulus dan remedial menunggu 48 jam.
- Menambahkan tes unit untuk penilaian dan validasi. Total tes lokal saat ini 6/6 lulus.
- Catatan integrasi: frontend belum dihubungkan ke endpoint jawaban/submit; API ini juga belum diuji terhadap skema Supabase aktual. Pastikan tabel `sesi_ujian` memiliki kolom `id,peserta_id,ujian_id,mulai_at,deadline_at,status,jumlah_soal,jawaban` dan `soal_kunci` memiliki `soal_id,jawaban` sebelum uji integrasi.


## Pekerjaan lanjutan checkpoint 3
- Halaman ujian siswa sekarang menampilkan soal pilihan ganda A-D, navigasi nomor, indikator progres, dan audio bila URL audio tersedia.
- Timer berjalan berdasarkan `deadline_at` dari server; saat waktu habis aplikasi mengirim ujian otomatis.
- Jawaban disimpan saat dipilih dan melalui autosave berkala.
- Sesi aktif dapat dipulihkan setelah halaman dimuat ulang.
- Soal dan kunci jawaban disimpan sebagai snapshot pada sesi agar perubahan bank soal setelah ujian dimulai tidak mengubah ujian yang sedang berjalan. Kunci tidak dikirim ke browser.
- Hasil ujian menampilkan nilai, grade, status, dan rincian kategori.
- Ditambahkan SQL migrasi `database/001_sesi_ujian.sql` untuk tabel sesi dan pengamanan RLS.
- Pemeriksaan sintaks Worker/frontend dan 6 tes otomatis lulus setelah perubahan.

## Hal yang masih menghalangi deployment produksi
- Jalankan SQL migrasi sesi di Supabase dan cocokkan nama/tipe kolom dengan skema proyek yang sebenarnya.
- Tabel `soal` dan `soal_kunci` harus berisi bank soal yang sudah divalidasi pengajar. Berkas pilot Bab 1-5 di Library ditandai perlu validasi, sehingga tidak boleh otomatis dijadikan bank ujian resmi.
- Integrasi real Supabase Auth, PostgREST, dan RLS belum bisa dinyatakan lulus tanpa akses proyek/secret; `.dev.vars` sengaja tidak dibuka.
- Dashboard admin/guru, UI Bank Soal lengkap, flashcard, penempatan, dan raport masih perlu dimigrasikan. Karena itu paket ini belum boleh dipromosikan sebagai pengganti penuh Apps Script.
- Belum dilakukan deployment Cloudflare.


## Pekerjaan lanjutan checkpoint 4
- Login admin/guru sekarang membuka panel administrasi, bukan pesan placeholder.
- UI Bank Soal terhubung ke API daftar, detail, tambah/edit, dan aktif/nonaktif.
- Ditambahkan pencarian, filter kategori/bab/status, dan pagination.
- Form mengelola kategori, bab, level, soal, opsi A-D, kunci, audio, pembahasan, point, dan status aktif.
- Endpoint simpan jawaban sementara memvalidasi ID soal terhadap snapshot sesi dan hanya menerima pilihan A-D atau kosong.
- Pemeriksaan sintaks Worker/frontend dan 6 tes otomatis lulus.

## Batasan checkpoint 4
- Dashboard statistik lengkap, flashcard, penempatan, dan raport masih belum dimigrasikan.
- UI Bank Soal dan alur ujian belum diuji browser nyata maupun terhadap Supabase proyek sebenarnya.
- Belum siap deploy produksi. Jangan gunakan untuk menggantikan Apps Script sebelum modul wajib dan integrasi nyata lulus.

## Pekerjaan lanjutan checkpoint 5
- Menambahkan endpoint `GET /api/admin/dashboard` untuk ringkasan total siswa, total pengerjaan, lulus, remedial, nilai per kategori tertinggi/terendah, dan 10 aktivitas ujian terakhir.
- Menghubungkan ringkasan dashboard ke panel admin melalui API yang memerlukan autentikasi Admin/Guru.
- Dashboard menggunakan tabel `peserta`, `hasil_ujian`, dan `hasil_kategori` yang telah ada pada skema migrasi.
- Pemeriksaan sintaks Worker/frontend lulus dan 6 tes otomatis yang tersedia tetap lulus.
- Batasan: dashboard ini baru ringkasan dasar; grafik batch/gender dan sertifikat belum terhubung ke database Data Siswa. UI dashboard dan Bank Soal masih ditampilkan pada satu panel, belum navigasi modul terpisah. Belum diuji terhadap Supabase nyata.


## Pekerjaan lanjutan checkpoint 6
- Menambahkan migrasi SQL `database/002_flashcard.sql` untuk tabel flashcard dengan kolom sesuai struktur lama 11 bidang.
- Menambahkan API siswa untuk mengambil paket flashcard Bab 1–5, 1–10, 1–15, 1–20, 1–25, dan 1–30; hanya kartu berstatus AKTIF yang dikirim.
- Menambahkan API Admin/Guru untuk pencarian/filter, tambah/edit, dan aktif/nonaktif flashcard.
- Menambahkan tampilan belajar flashcard siswa dengan balik kartu dan navigasi kartu.
- Menambahkan tab Admin/Guru untuk pengelolaan flashcard dan tampilan baca data penempatan.
- Pemeriksaan sintaks Worker/frontend dan 6 tes otomatis yang tersedia lulus.
- Batasan: tabel `flashcard` harus dibuat dengan menjalankan SQL migrasi; data flashcard belum diimpor. Modul penempatan hanya membaca tabel `penempatan`; belum ada form perubahan data. Belum diuji dengan Supabase proyek sebenarnya atau browser end-to-end. Raport, grafik dashboard batch/gender dan sertifikat, serta sinkronisasi final Data Siswa masih belum selesai. Belum siap deploy produksi.

## Pekerjaan lanjutan checkpoint 7 — fondasi data raport
- Memeriksa workbook `Form Laporan Belajar lokal1.xlsm` secara langsung: sheet `list`, `Raport`, `foto`, dan `Nilai Tes`; lembar Raport menggunakan area cetak A1:Y43, 11 minggu, 4 kompetensi, 3 penilaian sikap, absensi, dan level percakapan.
- Menambahkan inti validasi dan perhitungan raport (`src/report-core.js`) dengan ambang grade persis dari rumus workbook (A >90, B >75, C >60, D >25, selain itu E). Ambang ini sengaja tidak disamakan dengan grade ujian.
- Menambahkan migrasi SQL `database/003_raport.sql` untuk data mingguan dan identitas/periode raport.
- Menambahkan tiga tes unit khusus perhitungan dan validasi raport.
- Belum membuat ekspor XLSM/PDF. VBA pada workbook tidak berjalan di Cloudflare Worker; ekspor dengan tata letak yang sama masih harus direplikasi dan diuji terhadap file sumber. API dan UI input raport juga belum selesai.

## Checkpoint 8 - Report API and Admin UI

- Added authenticated report endpoints: admin/guru report student list and per-student detail, student-only own report read, and admin/guru save for report identity plus W01-W11.
- Added validation for weekly scores, absences, attitude grades, teacher notes, period date order and valid calendar dates.
- Added Admin Report tab with student selection, identity fields, 11-week score/attendance/attitude editor, and summary calculation.
- Added browser print/PDF preview based on the report's core sections. This is a first web print layout, not yet verified pixel-identical to the original Excel print area; exact visual parity remains pending.
- Added mocked Worker route tests for admin access and student denial.
- Local checks: `node --check` for Worker/report-core/frontend JS; `node --test` = 13 passing, 0 failing.
- Not tested against live Supabase; no deploy performed. `.dev.vars` remains excluded and unopened.


## Checkpoint 9 - Dashboard charts

- Dashboard API now reads the Data Siswa source in read-only mode for `batch`, `gender`, and `n4`, matching the legacy dashboard's gender normalization and certificate buckets (N4, A2, A1, Belum Bersertifikat, Lainnya).
- Dashboard now renders six requested summary cards, a per-batch Pria/Wanita stacked bar display, a certificate donut, and the latest ten activities; the separate analysis panel is not added.
- Dashboard remains usable if Data Siswa secrets are not configured: the main exam summary loads and the UI shows a clear Data Siswa connection note.
- Added a mocked test for this degraded-but-usable dashboard mode.
- Local `node --check` and `node --test`: 14 tests pass, 0 fail. No live Supabase verification and no deployment.
- Added a student-side Raport panel on the student home screen. It reads only `/api/student/raport`, which scopes every query to the authenticated participant ID.
