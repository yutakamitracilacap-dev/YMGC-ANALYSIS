
const API = '/api';
let passwordAwal = '';
let sesiUjianAktif = null;
let soalUjianAktif = [];
let jawabanUjianAktif = {};
let nomorSoalAktif = 0;
let timerUjian = null;
let autosaveUjian = null;
let sedangSubmit = false;
let simpanBerjalan = false;
let simpanTertunda = false;

async function api(path, options = {}) {
  const token = localStorage.getItem('ymgc_access_token');
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(API + path, { ...options, headers });
  const data = await res.json().catch(() => ({
    error: 'Respons server tidak valid.'
  }));

  if (!res.ok) throw new Error(data.error || data.message || `Permintaan gagal (${res.status})`);
  return data;
}

function pesan(id, text, error = true) {
  const el = document.getElementById(id);
  if (el) {
    el.textContent = text;
    el.style.color = error ? '#bd3030' : '#16803d';
  }
}

async function prosesLogin() {
  const loginId = document.getElementById('loginId')?.value.trim();
  const password = document.getElementById('password')?.value;

  if (!loginId || !password) {
    pesan('pesan', 'Masukkan Login ID dan password.');
    return;
  }

  const btn = document.querySelector('.ymg-enter');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'MEMERIKSA...';
  }

  try {
    const d = await api('/auth/student', {
      method: 'POST',
      body: JSON.stringify({ loginId, password })
    });

    passwordAwal = password;

    localStorage.setItem('ymgc_access_token', d.access_token);
    localStorage.setItem('ymgc_user', JSON.stringify(d.user));

      tampilBerandaSiswa(d.user.nama);
   
  } catch (e) {
    pesan('pesan', e.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '➜ MASUK KE LMS';
    }
  }
}

function tampilGantiPassword(nama) {
  document.getElementById('app').innerHTML = `
    <section style="font-family:Arial;padding:28px;max-width:440px;margin:8vh auto;background:white;border-radius:18px;box-shadow:0 8px 32px #1232">
      <h2>Ganti Password</h2>
      <p>Selamat datang, ${escapeHtml(nama)}.</p>
      <p>Silakan buat password baru sebelum melanjutkan ke YMGC Learning.</p>

      <form onsubmit="event.preventDefault();prosesGantiPassword();">
        <label>Password Baru</label>
        <input id="passwordBaru" type="password" minlength="8" required
          style="box-sizing:border-box;width:100%;padding:12px;margin:8px 0 16px">

        <label>Ulangi Password Baru</label>
        <input id="konfirmasiPassword" type="password" minlength="8" required
          style="box-sizing:border-box;width:100%;padding:12px;margin:8px 0 16px">

        <p id="pesanGanti"></p>
        <button id="tombolGanti" type="submit"
          style="width:100%;padding:13px;cursor:pointer">
          SIMPAN PASSWORD BARU
        </button>
      </form>
    </section>
  `;
}

async function prosesGantiPassword() {
  const passwordBaru = document.getElementById('passwordBaru')?.value || '';
  const konfirmasi = document.getElementById('konfirmasiPassword')?.value || '';

  if (passwordBaru.length < 8) {
    pesan('pesanGanti', 'Password minimal 8 karakter.');
    return;
  }

  if (passwordBaru !== konfirmasi) {
    pesan('pesanGanti', 'Konfirmasi password tidak sama.');
    return;
  }

  if (passwordBaru === passwordAwal) {
    pesan('pesanGanti', 'Password baru harus berbeda dari password awal.');
    return;
  }

  const btn = document.getElementById('tombolGanti');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'MENYIMPAN...';
  }

  try {
    await api('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ passwordBaru })
    });

    const user = JSON.parse(localStorage.getItem('ymgc_user') || '{}');
    user.wajib_ganti_password = false;
    localStorage.setItem('ymgc_user', JSON.stringify(user));

    passwordAwal = '';
    tampilBerandaSiswa(user.nama);

  } catch (e) {
    pesan('pesanGanti', e.message);
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'SIMPAN PASSWORD BARU';
    }
  }
}


async function tampilBerandaSiswa(nama) {
  const app = document.getElementById('app');

  app.innerHTML = `
    <section style="font-family:Arial;padding:28px;max-width:720px;margin:8vh auto;background:white;border-radius:18px;box-shadow:0 8px 32px #1232">
      <h2>Selamat datang, ${escapeHtml(nama)}</h2>

      <h3>DAFTAR UJIAN</h3>

      <div id="daftarUjian">Memuat daftar ujian...</div>
      <hr style="margin:24px 0;border:0;border-top:1px solid #dce5ef">
      <h3>FLASHCARD BAHASA JEPANG</h3>
      <p>Belajar huruf, kosakata, dan ungkapan berdasarkan bab.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${[5,10,15,20,25,30].map(n=>`<button type="button" onclick="muatFlashcardSiswa(${n})" style="padding:10px 14px;cursor:pointer">Bab 1–${n}</button>`).join('')}
      </div>
      <div id="flashcardBelajar" style="margin-top:16px"></div>
      <hr style="margin:24px 0;border:0;border-top:1px solid #dce5ef">
      <h3>RAPORT HASIL BELAJAR</h3>
      <p>Lihat penilaian mingguan dan perkembangan belajar Anda.</p>
      <button type="button" onclick="muatRaportSiswa()" style="padding:10px 14px;cursor:pointer">Lihat Raport</button>
      <div id="raportSiswa" style="margin-top:14px"></div>
      <button onclick="keluar()">Keluar</button>
    </section>
  `;

  try {
    const data = await api('/student/exams');
    const tempat = document.getElementById('daftarUjian');

    if (!tempat) return;

    // Pulihkan sesi yang masih berlangsung meskipun ujian sudah dinonaktifkan admin.
    const sesiAktif = await api('/student/exams/active');
    if (sesiAktif.aktif) {
      sesiUjianAktif = sesiAktif.sesi;
      soalUjianAktif = sesiAktif.soal;
      jawabanUjianAktif = { ...(sesiAktif.sesi.jawaban || {}) };
      nomorSoalAktif = 0;
      sedangSubmit = false;
      tampilLayarUjian(sesiAktif.ujian);
      mulaiTimerUjian();
      return;
    }

    if (!data.ujian || data.ujian.length === 0) {
      tempat.innerHTML = '<p>Belum ada ujian yang tersedia.</p>';
      return;
    }

    tempat.innerHTML = `
      <select id="pilihanUjian"
        style="width:100%;padding:12px;margin:12px 0;font-size:16px">
        <option value="">-- Pilih Ujian --</option>
        ${data.ujian.map(u => `
          <option value="${escapeHtml(u.id)}">
            ${escapeHtml(u.nama)} - ${Number(u.timer_menit)} menit
          </option>
        `).join('')}
      </select>

      <button id="btnMulaiUjian"
        style="width:100%;padding:12px;font-size:16px;cursor:pointer">
        Mulai Ujian
      </button>
    `;

    document.getElementById('btnMulaiUjian').onclick = mulaiUjian;

  } catch (e) {
    const tempat = document.getElementById('daftarUjian');
    if (tempat) {
      tempat.innerHTML =
        `<p>Gagal memuat ujian: ${escapeHtml(e.message)}</p>`;
    }
  }
}

async function mulaiUjian() {
  const pilihan = document.getElementById('pilihanUjian');
  const tombol = document.getElementById('btnMulaiUjian');

  if (!pilihan || !pilihan.value) {
    alert('Silakan pilih ujian terlebih dahulu.');
    return;
  }

  tombol.disabled = true;
  tombol.textContent = 'Menyiapkan ujian...';

  try {
    const data = await api('/student/exams/start', {
      method: 'POST',
      body: JSON.stringify({
        ujianId: pilihan.value
      })
    });

    if (!data.ok) {
      throw new Error(data.error || 'Gagal memulai ujian.');
    }

    if (!data.sesi?.id || !data.sesi?.deadline_at || !Array.isArray(data.soal) || !data.soal.length) {
      throw new Error('Data sesi ujian dari server tidak lengkap.');
    }
    sesiUjianAktif = data.sesi;
    soalUjianAktif = data.soal;
    jawabanUjianAktif = { ...(data.sesi.jawaban || {}) };
    nomorSoalAktif = 0;
    sedangSubmit = false;
    simpanTertunda = false;
    tampilLayarUjian(data.ujian);
    mulaiTimerUjian();

  } catch (e) {
    alert(e.message);
    tombol.disabled = false;
    tombol.textContent = 'Mulai Ujian';
  }
}



function tampilLayarUjian(ujian) {
  const app = document.getElementById('app');
  const nama = JSON.parse(localStorage.getItem('ymgc_user') || '{}').nama || 'Siswa';
  app.innerHTML = `
    <section class="exam-shell">
      <style>
        .exam-shell{font-family:Arial,sans-serif;max-width:1050px;margin:24px auto;padding:22px;background:#fff;border-radius:18px;box-shadow:0 8px 30px #1232;color:#18324d}
        .exam-head{display:flex;justify-content:space-between;gap:14px;align-items:center;flex-wrap:wrap;border-bottom:1px solid #dce5ef;padding-bottom:14px}
        .exam-timer{font-size:24px;font-weight:800;color:#1459a6;background:#edf5ff;padding:10px 16px;border-radius:12px;min-width:110px;text-align:center}
        .exam-progress{height:8px;background:#e8eef5;border-radius:8px;overflow:hidden;margin:18px 0}.exam-progress>div{height:100%;background:#2478d4;width:0;transition:width .2s}
        .exam-layout{display:grid;grid-template-columns:minmax(0,1fr) 230px;gap:22px}.exam-question{border:1px solid #dce5ef;border-radius:14px;padding:22px;min-height:300px}.exam-options{display:grid;gap:12px;margin-top:22px}.exam-option{display:flex;gap:12px;align-items:flex-start;padding:14px;border:1px solid #d5dfeb;border-radius:12px;cursor:pointer}.exam-option:has(input:checked){border-color:#2679d5;background:#f0f7ff}.exam-option input{margin-top:4px}.exam-nav{display:grid;grid-template-columns:repeat(5,1fr);gap:7px}.exam-nav button{padding:9px 4px;border:1px solid #ccd8e5;background:#fff;border-radius:8px;cursor:pointer}.exam-nav button.done{background:#dff4e6;border-color:#7ac895}.exam-nav button.active{background:#1768bd;color:#fff;border-color:#1768bd}.exam-actions{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:18px}.exam-actions button,.exam-submit{padding:12px 18px;border:0;border-radius:9px;background:#1768bd;color:#fff;font-weight:700;cursor:pointer}.exam-actions button:disabled{opacity:.45;cursor:not-allowed}.exam-submit{background:#b83232}.exam-save{font-size:12px;color:#54718e;margin-top:12px}.exam-result{text-align:center}.exam-result .score{font-size:44px;font-weight:800;color:#155da9}.exam-result table{width:100%;border-collapse:collapse;margin-top:22px}.exam-result th,.exam-result td{padding:10px;border-bottom:1px solid #e1e8f0;text-align:left}.exam-status{font-size:22px;font-weight:800;margin:12px}.exam-status.pass{color:#16803d}.exam-status.fail{color:#bd3030}
        @media(max-width:720px){.exam-shell{margin:8px;padding:14px}.exam-layout{grid-template-columns:1fr}.exam-question{padding:16px}.exam-nav{grid-template-columns:repeat(8,1fr)}.exam-timer{font-size:20px}}
      </style>
      <div class="exam-head"><div><h2 style="margin:0 0 6px">${escapeHtml(ujian?.nama || 'Ujian Bahasa Jepang')}</h2><div>${escapeHtml(nama)} · ${soalUjianAktif.length} soal</div></div><div><div style="font-size:11px;text-align:center;margin-bottom:4px">SISA WAKTU</div><div id="examTimer" class="exam-timer">--:--</div></div></div>
      <div class="exam-progress"><div id="examProgress"></div></div>
      <div class="exam-layout"><div><div id="examQuestion" class="exam-question"></div><div class="exam-actions"><button id="examPrev" type="button" onclick="pindahSoalUjian(-1)">← Sebelumnya</button><button id="examNext" type="button" onclick="pindahSoalUjian(1)">Berikutnya →</button><button class="exam-submit" type="button" onclick="kirimUjian(false)">Selesai Ujian</button></div><div id="examSaveStatus" class="exam-save">Jawaban akan tersimpan otomatis.</div></div><aside><h3 style="margin-top:0">Navigasi Soal</h3><div id="examNavigator" class="exam-nav"></div><p style="font-size:12px;color:#60758c;margin-top:14px">Hijau: sudah dijawab<br>Biru: soal aktif</p></aside></div>
    </section>`;
  renderSoalUjian();
  if (timerUjian) clearInterval(timerUjian);
  if (autosaveUjian) clearInterval(autosaveUjian);
  autosaveUjian = setInterval(() => simpanJawabanUjian(false), 12000);
  window.onbeforeunload = () => sedangSubmit ? undefined : 'Ujian masih berlangsung. Pastikan jawaban tersimpan sebelum meninggalkan halaman.';
}

function renderSoalUjian() {
  const soal = soalUjianAktif[nomorSoalAktif];
  if (!soal) return;
  const pilihan = [ ['A',soal.opsi_a],['B',soal.opsi_b],['C',soal.opsi_c],['D',soal.opsi_d] ];
  const jawaban = String(jawabanUjianAktif[soal.id] || '').toUpperCase();
  const audio = soal.audio ? `<audio controls preload="none" style="width:100%;margin-top:14px" src="${escapeHtml(soal.audio)}">Browser tidak mendukung audio.</audio>` : '';
  document.getElementById('examQuestion').innerHTML = `
    <div style="font-size:12px;color:#60758c;font-weight:700">SOAL ${nomorSoalAktif+1} DARI ${soalUjianAktif.length} · ${escapeHtml(soal.kategori || '')} · BAB ${escapeHtml(soal.bab ?? '')}</div>
    <h3 style="font-size:19px;line-height:1.6;margin:18px 0">${escapeHtml(soal.soal || '')}</h3>${audio}
    <div class="exam-options">${pilihan.map(([huruf,teks]) => `<label class="exam-option"><input type="radio" name="jawabanUjian" value="${huruf}" ${jawaban===huruf?'checked':''} onchange="pilihJawabanUjian('${huruf}')"><span><b>${huruf}.</b> ${escapeHtml(teks || '')}</span></label>`).join('')}</div>`;
  document.getElementById('examPrev').disabled = nomorSoalAktif === 0;
  document.getElementById('examNext').disabled = nomorSoalAktif === soalUjianAktif.length - 1;
  document.getElementById('examProgress').style.width = `${(Object.keys(jawabanUjianAktif).filter(id => jawabanUjianAktif[id]).length / soalUjianAktif.length)*100}%`;
  document.getElementById('examNavigator').innerHTML = soalUjianAktif.map((s,i) => `<button type="button" class="${i===nomorSoalAktif?'active':''} ${jawabanUjianAktif[s.id]?'done':''}" onclick="lompatSoalUjian(${i})">${i+1}</button>`).join('');
}

function pilihJawabanUjian(huruf) {
  const id = soalUjianAktif[nomorSoalAktif]?.id;
  if (!id || sedangSubmit) return;
  jawabanUjianAktif[id] = huruf;
  renderSoalUjian();
  simpanJawabanUjian(false);
}
function pindahSoalUjian(arah) { const tujuan=nomorSoalAktif+arah; if(tujuan>=0&&tujuan<soalUjianAktif.length){nomorSoalAktif=tujuan;renderSoalUjian();} }
function lompatSoalUjian(index) { if(index>=0&&index<soalUjianAktif.length){nomorSoalAktif=index;renderSoalUjian();} }

async function simpanJawabanUjian(tampilkan=true) {
  if (!sesiUjianAktif?.id || sedangSubmit || simpanBerjalan) { if(simpanBerjalan) simpanTertunda=true; return; }
  simpanBerjalan=true;
  const status=document.getElementById('examSaveStatus');
  if(status&&tampilkan) status.textContent='Menyimpan jawaban...';
  try {
    await api('/student/exams/answer',{method:'PATCH',body:JSON.stringify({sessionId:sesiUjianAktif.id,jawaban:jawabanUjianAktif})});
    if(status) status.textContent='Jawaban tersimpan otomatis.';
    simpanTertunda=false;
  } catch(e) {
    if(status) status.textContent='Belum tersimpan: '+e.message+'. Sistem akan mencoba lagi.';
    simpanTertunda=true;
  } finally {
    simpanBerjalan=false;
    if(simpanTertunda&&!sedangSubmit) setTimeout(()=>simpanJawabanUjian(true),1500);
  }
}

function mulaiTimerUjian() {
  const deadline = new Date(sesiUjianAktif.deadline_at).getTime();
  const tick = () => {
    const sisa=Math.max(0,Math.ceil((deadline-Date.now())/1000));
    const el=document.getElementById('examTimer');
    if(el){el.textContent=String(Math.floor(sisa/60)).padStart(2,'0')+':'+String(sisa%60).padStart(2,'0');if(sisa<=300)el.style.color='#bd3030';}
    if(sisa<=0){clearInterval(timerUjian);kirimUjian(true);}
  };
  tick();
  timerUjian=setInterval(tick,1000);
}

async function kirimUjian(otomatis=false) {
  if(sedangSubmit||!sesiUjianAktif?.id)return;
  const terjawab=Object.values(jawabanUjianAktif).filter(Boolean).length;
  if(!otomatis&&!confirm(`Anda sudah menjawab ${terjawab} dari ${soalUjianAktif.length} soal. Kirim hasil ujian sekarang?`))return;
  sedangSubmit=true;
  if(timerUjian)clearInterval(timerUjian);
  if(autosaveUjian)clearInterval(autosaveUjian);
  const app=document.getElementById('app');
  app.innerHTML='<section style="font-family:Arial;max-width:600px;margin:10vh auto;padding:28px;background:white;border-radius:16px"><h2>Menyimpan hasil ujian...</h2><p>Mohon jangan menutup halaman.</p></section>';
  try {
    if(simpanBerjalan) await new Promise(resolve=>{const wait=setInterval(()=>{if(!simpanBerjalan){clearInterval(wait);resolve();}},100);});
    try {
      await api('/student/exams/answer',{method:'PATCH',body:JSON.stringify({sessionId:sesiUjianAktif.id,jawaban:jawabanUjianAktif})});
    } catch(saveError) {
      if(!otomatis) throw new Error('Jawaban terakhir belum berhasil disimpan. Periksa koneksi lalu coba kirim lagi. '+saveError.message);
    }
    const data=await api('/student/exams/submit',{method:'POST',body:JSON.stringify({sessionId:sesiUjianAktif.id})});
    tampilHasilUjian(data.hasil);
  } catch(e) {
    sedangSubmit=false;
    app.innerHTML=`<section style="font-family:Arial;max-width:600px;margin:10vh auto;padding:28px;background:white;border-radius:16px"><h2>Hasil belum tersimpan</h2><p>${escapeHtml(e.message)}</p><button onclick="kirimUjian(true)">Coba kirim lagi</button></section>`;
  }
}

function tampilHasilUjian(hasil) {
  window.onbeforeunload=null;
  const lulus=hasil.status==='LULUS';
  document.getElementById('app').innerHTML=`<section class="exam-shell exam-result"><h1>HASIL UJIAN</h1><h2>${escapeHtml(JSON.parse(localStorage.getItem('ymgc_user')||'{}').nama||'Siswa')}</h2><div class="score">${Number(hasil.nilai)} </div><div>Nilai Ujian · Grade ${escapeHtml(hasil.grade)}</div><div class="exam-status ${lulus?'pass':'fail'}">${lulus?'🎉 LULUS':'📚 REMEDIAL'}</div><p>Benar: <b>${hasil.benar}</b> · Salah: <b>${hasil.salah}</b> · Total: <b>${hasil.jumlah_soal}</b></p><p>${lulus?'Selamat, Anda telah lulus ujian ini.':'Remedial dapat diikuti setelah masa tunggu 48 jam.'}</p><h3>RINCIAN NILAI PER KATEGORI</h3><table><thead><tr><th>Kategori</th><th>Jumlah</th><th>Benar</th><th>Salah</th><th>Nilai</th></tr></thead><tbody>${(hasil.kategori||[]).map(x=>`<tr><td>${escapeHtml(x.kategori)}</td><td>${x.jumlah_soal}</td><td>${x.benar}</td><td>${x.salah}</td><td>${x.nilai}</td></tr>`).join('')}</tbody></table><button style="margin-top:24px;padding:12px 20px;background:#1768bd;color:#fff;border:0;border-radius:9px" onclick="tampilBerandaSiswa(JSON.parse(localStorage.getItem('ymgc_user')||'{}').nama)">Kembali ke Daftar Ujian</button></section>`;
}

function tampilLoginAdmin() {
  const t = document.getElementById('adminLoginTemplate');
  if (!t) return;
  document.getElementById('app').innerHTML = t.innerHTML;
}

function kembaliKeLogin() {
  location.reload();
}

async function prosesLoginAdmin() {
  const username = document.getElementById('adminUser')?.value.trim();
  const password = document.getElementById('adminPass')?.value;

  if (!username || !password) {
    pesan('pesanAdmin', 'Masukkan username dan password.');
    return;
  }

  try {
    const d = await api('/auth/admin', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });

    localStorage.setItem('ymgc_access_token', d.access_token);
    localStorage.setItem('ymgc_user', JSON.stringify(d.user));

    tampilPanelAdmin();
  } catch (e) {
    pesan('pesanAdmin', e.message);
  }
}


let halamanBankSoal = 1;
let filterBankSoal = { q: '', kategori: '', bab: '', level: '', status: 'semua' };

async function tampilPanelAdmin() {
  const user = JSON.parse(localStorage.getItem('ymgc_user') || '{}');
  document.getElementById('app').innerHTML = `
    <main class="admin-shell" style="font-family:Arial;max-width:1200px;margin:22px auto;padding:22px;background:#fff;border-radius:16px;box-shadow:0 8px 28px #1232;color:#18324d">
      <style>
        .admin-toolbar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:18px 0}
        .admin-toolbar input,.admin-toolbar select,.bank-form input,.bank-form select,.bank-form textarea{padding:10px;border:1px solid #ccd8e5;border-radius:8px;font:inherit;box-sizing:border-box}
        .admin-toolbar input{flex:1;min-width:180px}.admin-btn{border:0;border-radius:8px;padding:10px 14px;background:#1768bd;color:#fff;cursor:pointer;font-weight:700}.admin-btn.secondary{background:#63758a}.admin-btn.danger{background:#b83232}
        .bank-table-wrap{overflow:auto}.bank-table{width:100%;border-collapse:collapse;min-width:760px}.bank-table th,.bank-table td{padding:11px;border-bottom:1px solid #e2e9f1;text-align:left;vertical-align:top}.bank-table th{background:#f2f6fb}.bank-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.bank-form label{display:grid;gap:6px;font-size:13px;font-weight:700}.bank-form .wide{grid-column:1/-1}.bank-form textarea{min-height:95px;resize:vertical}.bank-form input[type=checkbox]{width:auto}.admin-modal{position:fixed;inset:0;background:#10243b99;display:flex;align-items:center;justify-content:center;padding:16px;z-index:9999}.admin-modal>div{background:white;border-radius:14px;padding:22px;width:min(760px,100%);max-height:90vh;overflow:auto}
        @media(max-width:650px){.bank-form{grid-template-columns:1fr}.bank-form .wide{grid-column:auto}}
      </style>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><h1 style="margin:0">YMGC Learning · Admin</h1><p style="margin:6px 0">Masuk sebagai ${escapeHtml(user.username || user.nama || 'Admin')} (${escapeHtml(user.role || '')})</p></div><button class="admin-btn secondary" onclick="keluar()">Keluar</button></div>
      <nav style="display:flex;gap:8px;flex-wrap:wrap;border-bottom:1px solid #dce5ef;padding:12px 0"><button class="admin-btn" onclick="pilihAdminTab('dashboardAdmin')">Dashboard</button><button class="admin-btn" onclick="pilihAdminTab('bankAdmin')">Bank Soal</button><button class="admin-btn" onclick="pilihAdminTab('flashcardAdmin')">Flashcard</button><button class="admin-btn" onclick="pilihAdminTab('penempatanAdmin')">Penempatan</button><button class="admin-btn" onclick="pilihAdminTab('raportAdmin')">Raport</button></nav>
      <section id="dashboardAdmin" style="margin:16px 0"><h2>Ringkasan Dashboard</h2><p>Memuat data...</p></section>
      <section id="bankAdmin" style="display:none"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h2>Bank Soal</h2><button class="admin-btn" onclick="formBankSoal()">+ Tambah Soal</button></div>
        <div class="admin-toolbar"><input id="bankCari" placeholder="Cari ID, kategori, bab, atau isi soal" value="${escapeHtml(filterBankSoal.q)}"><select id="bankKategori"><option value="">Semua kategori</option></select><select id="bankBab"><option value="">Semua bab</option>${Array.from({length:30},(_,i)=>`<option value="${i+1}" ${filterBankSoal.bab===String(i+1)?'selected':''}>Bab ${i+1}</option>`).join('')}</select><select id="bankStatus"><option value="semua">Semua status</option><option value="aktif">Aktif</option><option value="nonaktif">Nonaktif</option></select><button class="admin-btn" onclick="terapkanFilterBankSoal()">Cari</button></div>
        <div id="bankSoalPesan" role="status" style="margin:8px 0;color:#52677d">Memuat bank soal...</div><div class="bank-table-wrap"><table class="bank-table"><thead><tr><th>ID</th><th>Kategori / Bab</th><th>Soal</th><th>Status</th><th>Aksi</th></tr></thead><tbody id="bankSoalRows"></tbody></table></div><div id="bankSoalPaging" style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;gap:10px"></div>
      </section>
      <section id="flashcardAdmin" style="display:none;margin-top:18px"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h2>Kelola Flashcard</h2><button class="admin-btn" onclick="formFlashcardAdmin()">+ Tambah Flashcard</button></div><div class="admin-toolbar"><input id="flashCari" placeholder="Cari ID, jenis, kosakata, atau arti"><select id="flashJenis"><option value="">Semua jenis</option><option value="KANJI">Kanji</option><option value="GOI">Goi / Kosakata</option><option value="BUNPOU">Bunpou</option><option value="KAIWA">Kaiwa</option></select><select id="flashBab"><option value="">Semua bab</option>${Array.from({length:30},(_,i)=>`<option value="${i+1}">Bab ${i+1}</option>`).join('')}</select><select id="flashStatus"><option value="">Semua status</option><option>AKTIF</option><option>NONAKTIF</option></select><button class="admin-btn" onclick="muatFlashcardAdmin()">Cari</button></div><div id="flashAdminMsg"></div><div class="bank-table-wrap"><table class="bank-table"><thead><tr><th>ID</th><th>Jenis / Bab</th><th>Depan</th><th>Arti</th><th>Status</th><th>Aksi</th></tr></thead><tbody id="flashAdminRows"></tbody></table></div></section>
      <section id="penempatanAdmin" style="display:none;margin-top:18px"><h2>Data Penempatan</h2><div id="penempatanMsg">Memuat data...</div><div class="bank-table-wrap"><table class="bank-table"><thead><tr><th>Nama</th><th>Batch</th><th>Perusahaan</th><th>Jenis Kerja</th><th>Status</th><th>Lokasi</th><th>Tanggal Berangkat</th></tr></thead><tbody id="penempatanRows"></tbody></table></div></section>
      <section id="raportAdmin" style="display:none;margin-top:18px"><h2>Raport Siswa</h2><p>Input penilaian mingguan W01–W11. Nilai akhir dan predikat mengikuti rumus pada template raport.</p><div class="admin-toolbar"><select id="raportPeserta" onchange="muatDetailRaport(this.value)" style="min-width:260px"><option value="">Pilih siswa...</option></select><span id="raportStatus" role="status"></span></div><div id="raportEditor"></div></section>
    </main>`;
  await muatDashboard();
  await muatBankSoal(1);
}

function pilihAdminTab(id) {
  for (const key of ['dashboardAdmin','bankAdmin','flashcardAdmin','penempatanAdmin','raportAdmin']) {
    const el = document.getElementById(key);
    if (el) el.style.display = key === id ? 'block' : 'none';
  }
  if (id === 'dashboardAdmin') muatDashboard();
  if (id === 'bankAdmin') muatBankSoal(halamanBankSoal || 1);
  if (id === 'flashcardAdmin') muatFlashcardAdmin();
  if (id === 'penempatanAdmin') muatPenempatanAdmin();
  if (id === 'raportAdmin') muatDaftarRaport();
}

async function muatRaportSiswa() {
  const box = document.getElementById('raportSiswa'); if (!box) return;
  box.innerHTML = 'Memuat raport...';
  try {
    const d = await api('/student/raport');
    const names = {huruf_kosakata:'Huruf & Kosakata',percakapan:'Percakapan',pendengaran:'Pendengaran',pemahaman_bacaan:'Pemahaman Bacaan'};
    const subjects = Object.entries(names);
    box.innerHTML = `<div style="border:1px solid #dce5ef;border-radius:12px;padding:14px"><h3 style="margin-top:0">Raport ${escapeHtml(d.peserta?.nama || '')}</h3><p>Periode: ${escapeHtml(d.identitas?.periode_mulai || '-')} s.d. ${escapeHtml(d.identitas?.periode_selesai || '-')} · Wali Kelas: ${escapeHtml(d.identitas?.wali_kelas || '-')}</p><div style="overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr><th style="text-align:left">Kompetensi</th><th>Rata-rata</th><th>Predikat</th></tr></thead><tbody>${subjects.map(([key,label])=>`<tr><td style="padding:8px;border-bottom:1px solid #e3eaf1">${label}</td><td style="text-align:center;border-bottom:1px solid #e3eaf1">${d.ringkasan?.averages?.[key]?.average ?? '-'}</td><td style="text-align:center;border-bottom:1px solid #e3eaf1">${d.ringkasan?.averages?.[key]?.grade || '-'}</td></tr>`).join('')}</tbody></table></div><h4>Penilaian Mingguan</h4><div style="overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr><th>Minggu</th>${subjects.map(x=>`<th>${x[1]}</th>`).join('')}<th>Absensi</th></tr></thead><tbody>${(d.minggu||[]).map((w,i)=>`<tr><td>W${String(i+1).padStart(2,'0')}</td>${subjects.map(([key])=>`<td style="text-align:center">${w?.[key] ?? '-'}</td>`).join('')}<td style="text-align:center">${w?.absensi ?? '-'}</td></tr>`).join('')}</tbody></table></div><p style="margin-bottom:0">${escapeHtml(d.identitas?.komentar_percakapan || '')}</p></div>`;
  } catch (e) { box.innerHTML = `<p style="color:#b83232">Raport belum dapat dimuat: ${escapeHtml(e.message)}</p>`; }
}

async function muatFlashcardSiswa(maxBab) {
  const box = document.getElementById('flashcardBelajar');
  if (!box) return;
  box.innerHTML = 'Memuat flashcard...';
  try {
    const data = await api('/student/flashcards?maxBab=' + maxBab);
    const cards = data.cards || [];
    if (!cards.length) { box.innerHTML = `<p>Belum ada flashcard aktif untuk paket Bab 1–${maxBab}.</p>`; return; }
    let index = 0, dibalik = false, kategoriAktif = 'SEMUA';
    let activeCards = cards;
    const kategori = [...new Set(cards.map(c => c.jenis).filter(Boolean))].sort();
    const render = () => {
      if (!activeCards.length) { box.innerHTML = '<p>Tidak ada kartu untuk kategori ini.</p>'; return; }
      const c = activeCards[index];
      box.innerHTML = `<label style="display:block;margin:12px 0">Kategori <select id="filterJenisFlashcard" style="padding:8px" onchange="window.__filterFlashcard(this.value)"><option value="SEMUA" ${kategoriAktif==='SEMUA'?'selected':''}>Semua kategori</option>${kategori.map(k=>`<option value="${escapeHtml(k)}" ${kategoriAktif===k?'selected':''}>${escapeHtml(k)}</option>`).join('')}</select></label><div style="border:1px solid #cbd8e6;border-radius:16px;padding:24px;text-align:center;background:#f7faff;min-height:180px;display:flex;flex-direction:column;justify-content:center;cursor:pointer" onclick="window.__flipFlashcard()"><small>${escapeHtml(c.jenis)} · Bab ${c.bab} · ${index+1}/${activeCards.length}</small><h2 style="font-size:32px;margin:22px 0">${escapeHtml(dibalik ? (c.arti || c.romaji || c.cara_baca) : c.depan)}</h2>${dibalik ? `<p>${escapeHtml(c.cara_baca)} ${escapeHtml(c.romaji)}</p><p>${escapeHtml(c.contoh)}</p><p>${escapeHtml(c.arti_contoh)}</p><small>${escapeHtml(c.catatan)}</small>` : '<small>Ketuk kartu untuk melihat arti</small>'}</div><div style="display:flex;justify-content:space-between;gap:8px;margin-top:12px"><button type="button" onclick="window.__prevFlashcard()">Sebelumnya</button><button type="button" onclick="window.__flipFlashcard()">Balik Kartu</button><button type="button" onclick="window.__nextFlashcard()">Berikutnya</button></div>`;
    };
    window.__filterFlashcard = value => { kategoriAktif=value; activeCards=value==='SEMUA'?cards:cards.filter(c=>c.jenis===value); index=0; dibalik=false; render(); };
    window.__flipFlashcard = () => { dibalik = !dibalik; render(); };
    window.__prevFlashcard = () => { index = (index + activeCards.length - 1) % activeCards.length; dibalik = false; render(); };
    window.__nextFlashcard = () => { index = (index + 1) % activeCards.length; dibalik = false; render(); };
    render();
  } catch (e) { box.innerHTML = `<p style="color:#b83232">Gagal memuat flashcard: ${escapeHtml(e.message)}</p>`; }
}

async function muatFlashcardAdmin() {
  const msg = document.getElementById('flashAdminMsg'); if (!msg) return;
  msg.textContent = 'Memuat flashcard...';
  try {
    const params = new URLSearchParams({q:document.getElementById('flashCari')?.value.trim()||'',jenis:document.getElementById('flashJenis')?.value||'',bab:document.getElementById('flashBab')?.value||'',status:document.getElementById('flashStatus')?.value||''});
    const d = await api('/admin/flashcards?' + params);
    document.getElementById('flashAdminRows').innerHTML = (d.rows||[]).map(c=>`<tr><td>${escapeHtml(c.id)}</td><td>${escapeHtml(c.jenis)}<br>Bab ${c.bab}</td><td>${escapeHtml(c.depan)}</td><td>${escapeHtml(c.arti)}</td><td>${escapeHtml(c.status)}</td><td><button class="admin-btn" onclick="editFlashcardAdmin('${encodeURIComponent(c.id)}')">Edit</button> <button class="admin-btn secondary" onclick="statusFlashcardAdmin('${encodeURIComponent(c.id)}','${c.status==='AKTIF'?'NONAKTIF':'AKTIF'}')">${c.status==='AKTIF'?'Nonaktifkan':'Aktifkan'}</button></td></tr>`).join('') || '<tr><td colspan="6">Belum ada data.</td></tr>';
    msg.textContent = `${d.total} flashcard ditemukan.`;
  } catch(e) { msg.textContent = 'Gagal memuat: ' + e.message; }
}

async function editFlashcardAdmin(idEncoded) {
  try { const d=await api('/admin/flashcards?q='+idEncoded); const row=(d.rows||[]).find(x=>x.id===decodeURIComponent(idEncoded)); if(!row) throw new Error('Flashcard tidak ditemukan.'); formFlashcardAdmin(row); }
  catch(e) { alert(e.message); }
}

function formFlashcardAdmin(c={}) {
  const old=document.getElementById('flashModal'); if(old)old.remove();
  const modal=document.createElement('div'); modal.id='flashModal'; modal.className='admin-modal';
  modal.innerHTML=`<div><h2>${c.id?'Edit':'Tambah'} Flashcard</h2><form id="flashForm" class="bank-form"><label>ID<input name="id" required ${c.id?'readonly':''} value="${escapeHtml(c.id||'')}"></label><label>Jenis<select name="jenis">${['GOI','KANJI','BUNPOU','KAIWA'].map(x=>`<option ${c.jenis===x?'selected':''}>${x}</option>`).join('')}</select></label><label>Bab<input name="bab" type="number" min="1" max="30" required value="${escapeHtml(c.bab||1)}"></label><label>Depan<input name="depan" required value="${escapeHtml(c.depan||'')}"></label><label>Cara Baca<input name="cara_baca" value="${escapeHtml(c.cara_baca||'')}"></label><label>Romaji<input name="romaji" value="${escapeHtml(c.romaji||'')}"></label><label class="wide">Arti Indonesia<input name="arti" value="${escapeHtml(c.arti||'')}"></label><label class="wide">Contoh<textarea name="contoh">${escapeHtml(c.contoh||'')}</textarea></label><label class="wide">Arti Contoh<textarea name="arti_contoh">${escapeHtml(c.arti_contoh||'')}</textarea></label><label class="wide">Catatan<textarea name="catatan">${escapeHtml(c.catatan||'')}</textarea></label><label>Status<select name="status"><option ${c.status!=='NONAKTIF'?'selected':''}>AKTIF</option><option ${c.status==='NONAKTIF'?'selected':''}>NONAKTIF</option></select></label><div class="wide" style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="admin-btn secondary" onclick="document.getElementById('flashModal').remove()">Batal</button><button class="admin-btn">Simpan</button></div><p id="flashFormMsg" class="wide"></p></form></div>`;
  document.getElementById('app').appendChild(modal);
  modal.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();const payload=Object.fromEntries(new FormData(e.currentTarget).entries());payload.bab=Number(payload.bab);try{await api('/admin/flashcards',{method:'POST',body:JSON.stringify(payload)});document.getElementById('flashModal').remove();await muatFlashcardAdmin();}catch(err){document.getElementById('flashFormMsg').textContent=err.message;}});
}

async function statusFlashcardAdmin(idEncoded,status) {
  try { await api('/admin/flashcards/status',{method:'PATCH',body:JSON.stringify({id:decodeURIComponent(idEncoded),status})}); await muatFlashcardAdmin(); }
  catch(e) { alert(e.message); }
}


async function muatDaftarRaport() {
  const select = document.getElementById('raportPeserta');
  const status = document.getElementById('raportStatus');
  if (!select) return;
  status.textContent = 'Memuat daftar siswa...';
  try {
    const data = await api('/admin/raport');
    select.innerHTML = '<option value="">Pilih siswa...</option>' + (data.rows || []).map(x =>
      `<option value="${escapeHtml(x.id)}">${escapeHtml(x.nama)} · ${escapeHtml(x.login_id || '')} · ${x.minggu_terisi || 0}/11 minggu</option>`
    ).join('');
    status.textContent = `${(data.rows || []).length} siswa tersedia.`;
  } catch (e) { status.textContent = 'Gagal memuat daftar siswa: ' + e.message; }
}

async function muatDetailRaport(id) {
  const box = document.getElementById('raportEditor');
  if (!box) return;
  if (!id) { box.innerHTML = ''; return; }
  box.textContent = 'Memuat data raport...';
  try {
    const d = await api('/admin/raport?peserta_id=' + encodeURIComponent(id));
    box.dataset.studentName = d.peserta.nama || 'Siswa';
    box.dataset.loginId = d.peserta.login_id || '';
    box.dataset.studentClass = d.peserta.kelas || '';
    const ident = d.identitas || {};
    const weeks = d.minggu || Array(11).fill(null);
    const fields = [
      ['huruf_kosakata','Huruf & Kosakata'],['percakapan','Percakapan'],
      ['pendengaran','Pendengaran'],['pemahaman_bacaan','Pemahaman Bacaan']
    ];
    const attitudes = [['tanggung_jawab','Tanggung Jawab'],['patuh_peraturan','Patuh Peraturan'],['sopan_santun','Sopan Santun']];
    box.innerHTML = `<div style="padding:16px;border:1px solid #dce5ef;border-radius:12px;margin:12px 0;background:#f8fafc"><h3 style="margin-top:0">${escapeHtml(d.peserta.nama)} · Batch ${escapeHtml(d.peserta.kelas || '-')}</h3><div class="bank-form" id="raportIdentitas"><label>Periode Mulai<input type="date" name="periode_mulai" value="${escapeHtml(ident.periode_mulai || '')}"></label><label>Periode Selesai<input type="date" name="periode_selesai" value="${escapeHtml(ident.periode_selesai || '')}"></label><label>Wali Kelas<input name="wali_kelas" value="${escapeHtml(ident.wali_kelas || '')}"></label><label>Level Percakapan<input name="level_percakapan" placeholder="Contoh: A1-6" value="${escapeHtml(ident.level_percakapan || '')}"></label><label class="wide">Komentar Percakapan<textarea name="komentar_percakapan">${escapeHtml(ident.komentar_percakapan || '')}</textarea></label></div></div><div class="bank-table-wrap"><table class="bank-table" style="min-width:1000px"><thead><tr><th>Minggu</th>${fields.map(x=>`<th>${x[1]} (0–100)</th>`).join('')}<th>Absensi</th>${attitudes.map(x=>`<th>${x[1]}</th>`).join('')}<th>Catatan</th></tr></thead><tbody>${Array.from({length:11},(_,i)=>{const w=weeks[i]||{};return `<tr data-week="${i+1}"><th>W${String(i+1).padStart(2,'0')}</th>${fields.map(x=>`<td><input data-field="${x[0]}" type="number" min="0" max="100" step="0.01" value="${escapeHtml(w[x[0]] ?? '')}" style="width:85px;padding:7px"></td>`).join('')}<td><input data-field="absensi" type="number" min="0" max="366" step="1" value="${escapeHtml(w.absensi ?? '')}" style="width:65px;padding:7px"></td>${attitudes.map(x=>`<td><select data-field="${x[0]}" style="padding:7px"><option value="">-</option>${['A','B','C','D','E'].map(g=>`<option ${w[x[0]]===g?'selected':''}>${g}</option>`).join('')}</select></td>`).join('')}<td><input data-field="catatan" value="${escapeHtml(w.catatan || '')}" style="width:150px;padding:7px"></td></tr>`}).join('')}</tbody></table></div><div style="display:flex;justify-content:flex-end;gap:10px;margin:16px 0"><button class="admin-btn secondary" onclick="cetakRaportAktif()">Pratinjau / Cetak PDF</button><button class="admin-btn" onclick="simpanRaport('${escapeHtml(id)}')">Simpan Raport</button></div><div id="raportSimpanMsg" role="status"></div><div id="raportRingkasan" style="margin-top:14px"></div>`;
    tampilRingkasanRaport(d.ringkasan);
  } catch (e) { box.innerHTML = `<p style="color:#b83232">Gagal memuat raport: ${escapeHtml(e.message)}</p>`; }
}

function tampilRingkasanRaport(r) {
  const box = document.getElementById('raportRingkasan'); if (!box || !r) return;
  const names = {huruf_kosakata:'Huruf & Kosakata',percakapan:'Percakapan',pendengaran:'Pendengaran',pemahaman_bacaan:'Pemahaman Bacaan'};
  box.innerHTML = `<h3>Ringkasan Nilai</h3><div class="bank-table-wrap"><table class="bank-table"><thead><tr><th>Kompetensi</th><th>Rata-rata</th><th>Predikat</th></tr></thead><tbody>${Object.entries(r.averages || {}).map(([k,v])=>`<tr><td>${names[k] || escapeHtml(k)}</td><td>${v.average ?? '-'}</td><td>${v.grade || '-'}</td></tr>`).join('')}</tbody></table></div><small>${r.weeks_filled || 0} dari 11 minggu telah diisi.</small>`;
}

function cetakRaportAktif() {
  const selected = document.getElementById('raportPeserta');
  const pesertaNama = document.getElementById('raportEditor')?.dataset.studentName || 'Siswa';
  const loginId = document.getElementById('raportEditor')?.dataset.loginId || '';
  const kelas = document.getElementById('raportEditor')?.dataset.studentClass || '';
  if (!selected?.value) return;
  const ident = Object.fromEntries(new FormData(document.getElementById('raportIdentitas')).entries());
  const rows = [...document.querySelectorAll('#raportEditor tbody tr[data-week]')].map(tr => {
    const o = { minggu: Number(tr.dataset.week) };
    tr.querySelectorAll('[data-field]').forEach(el => o[el.dataset.field] = el.value);
    return o;
  });
  const subjects = [['huruf_kosakata','Huruf & Kosakata'],['percakapan','Percakapan'],['pendengaran','Pendengaran'],['pemahaman_bacaan','Pemahaman Bacaan']];
  const attitudes = [['tanggung_jawab','Tanggung Jawab'],['patuh_peraturan','Patuh Peraturan'],['sopan_santun','Sopan Santun']];
  const esc = escapeHtml;
  const tableRows = subjects.map(([key,label]) => `<tr><th>${label}</th>${rows.map(w=>`<td>${esc(w[key] || '-')}</td>`).join('')}</tr>`).join('');
  const weeklySummary = rows.map(w => { const vals=subjects.map(([key])=>w[key]).filter(v=>v!==''&&v!==null&&v!==undefined).map(Number).filter(Number.isFinite); const avg=vals.length?Math.round(vals.reduce((a,b)=>a+b,0)/vals.length):null; const grade=avg===null?'-':avg>90?'A':avg>75?'B':avg>60?'C':avg>25?'D':'E'; return {avg,grade}; });
  const attitudeRows = attitudes.map(([key,label]) => `<tr><th>${label}</th>${rows.map(w=>`<td>${esc(w[key] || '-')}</td>`).join('')}</tr>`).join('');
  const win = window.open('', '_blank');
  if (!win) { alert('Izinkan pop-up untuk membuka pratinjau raport.'); return; }
  win.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Raport - ${esc(pesertaNama)}</title><style>
    @page{size:A4 portrait;margin:10mm}*{box-sizing:border-box}body{font:10px Arial,sans-serif;color:#1d2935;margin:0}h1,h2,p{margin:0}.head{text-align:center;border-bottom:3px double #23384e;padding:0 0 9px;margin-bottom:12px}.head h1{font-size:18px;letter-spacing:1px}.head h2{font-size:12px;margin-top:4px}.head p{font-size:10px;margin-top:3px}.identity{display:grid;grid-template-columns:1fr 1fr;gap:5px 16px;margin:12px 0}.identity div{border-bottom:1px dotted #9aa7b4;padding:4px}.identity b{display:inline-block;width:112px}table{width:100%;border-collapse:collapse;margin:9px 0 13px;table-layout:fixed}th,td{border:1px solid #637487;padding:4px 2px;text-align:center;overflow-wrap:anywhere}th:first-child{width:24%;text-align:left}thead th{background:#eaf0f5}.section{font-weight:bold;background:#dce6ef;padding:6px;margin-top:10px}.note{border:1px solid #637487;padding:8px;min-height:40px}.foot{display:grid;grid-template-columns:1fr 1fr;gap:40px;text-align:center;margin-top:22px}.sign{border-top:1px solid #455;padding-top:5px;margin-top:35px}@media print{button{display:none}}
    </style></head><body><header class="head"><h1>学習通知書</h1><h2>LAPORAN PEMBELAJARAN</h2><p>LPK YUTAKA MITRA GLOBAL CILACAP</p></header>
    <section class="identity"><div><b>Nomor Induk Siswa</b>${esc(loginId || '-')}</div><div><b>Nama Lengkap</b>${esc(pesertaNama)}</div><div><b>Batch</b>${esc(kelas || '-')}</div><div><b>Masa Belajar</b>${esc(ident.periode_mulai || '-')} s.d. ${esc(ident.periode_selesai || '-')}</div><div><b>Wali Kelas</b>${esc(ident.wali_kelas || '-')}</div><div><b>Level Percakapan</b>${esc(ident.level_percakapan || '-')}</div></section>
    <div class="section">PENILAIAN PEMBELAJARAN MINGGUAN</div><table><thead><tr><th>Kompetensi</th>${rows.map(w=>`<th>W${String(w.minggu).padStart(2,'0')}</th>`).join('')}</tr></thead><tbody>${tableRows}<tr><th>Rata-rata</th>${weeklySummary.map(v=>`<td>${v.avg===null?'-':v.avg}</td>`).join('')}</tr><tr><th>Level Kemampuan</th>${weeklySummary.map(v=>`<td>${v.grade}</td>`).join('')}</tr><tr><th>Jumlah Ketidakhadiran</th>${rows.map(w=>`<td>${esc(w.absensi || '-')}</td>`).join('')}</tr></tbody></table>
    <div class="section">PENILAIAN SIKAP</div><table><thead><tr><th>Jenis Penilaian</th>${rows.map(w=>`<th>W${String(w.minggu).padStart(2,'0')}</th>`).join('')}</tr></thead><tbody>${attitudeRows}</tbody></table>
    <div class="section">KOMENTAR KEMAMPUAN KOMUNIKASI</div><div class="note">${esc(ident.komentar_percakapan || '-')}</div><div class="foot"><div><div class="sign">Siswa</div></div><div><div class="sign">Wali Kelas · ${esc(ident.wali_kelas || '')}</div></div></div><p style="margin-top:14px;text-align:center;color:#667">Dokumen raport YMGC Learning</p><script>window.onload=()=>window.print();</script></body></html>`);
  win.document.close();
}

async function simpanRaport(pesertaId) {
  const msg = document.getElementById('raportSimpanMsg');
  const identForm = document.getElementById('raportIdentitas');
  const identitas = Object.fromEntries(new FormData(identForm).entries());
  const minggu = [...document.querySelectorAll('#raportEditor tbody tr[data-week]')].map(tr => {
    const row = { minggu: Number(tr.dataset.week) };
    tr.querySelectorAll('[data-field]').forEach(el => row[el.dataset.field] = el.value);
    return row;
  }).filter(row => Object.entries(row).some(([k,v]) => k !== 'minggu' && v !== ''));
  msg.textContent = 'Menyimpan raport...';
  try {
    const d = await api('/admin/raport', {method:'POST', body:JSON.stringify({peserta_id:pesertaId, identitas, minggu})});
    msg.style.color = '#16803d'; msg.textContent = d.message || 'Raport tersimpan.';
    tampilRingkasanRaport(d.ringkasan);
    await muatDaftarRaport();
  } catch (e) { msg.style.color = '#bd3030'; msg.textContent = 'Gagal menyimpan: ' + e.message; }
}

async function muatPenempatanAdmin() {
  const msg=document.getElementById('penempatanMsg'); if(!msg)return; msg.textContent='Memuat data penempatan...';
  try { const d=await api('/admin/penempatan'); document.getElementById('penempatanRows').innerHTML=(d.rows||[]).map(x=>`<tr><td>${escapeHtml(x.nama)}</td><td>${escapeHtml(x.batch)}</td><td>${escapeHtml(x.perusahaan)}</td><td>${escapeHtml(x.jenis_kerja)}</td><td>${escapeHtml(x.status_penempatan)}</td><td>${escapeHtml(x.lokasi)}</td><td>${escapeHtml(x.tanggal_berangkat)}</td></tr>`).join('')||'<tr><td colspan="7">Belum ada data penempatan.</td></tr>'; msg.textContent=`${(d.rows||[]).length} data penempatan.`; }
  catch(e) { msg.textContent='Gagal memuat data penempatan: '+e.message; }
}

async function muatDashboard() {
  const el=document.getElementById('dashboardAdmin'); if(!el)return;
  el.innerHTML='<h2>Ringkasan Dashboard</h2><p>Memuat data...</p>';
  try {
    const d=await api('/admin/dashboard'); const r=d.ringkasan||{};
    const cards=[ ['Total Siswa',r.total_siswa], ['Total Pengerjaan',r.total_pengerjaan], ['Lulus',r.lulus], ['Remedial',r.remedial], ['Nilai Tertinggi',r.kategori_tertinggi?`${escapeHtml(r.kategori_tertinggi.kategori)} (${r.kategori_tertinggi.nilai})`:'-'], ['Nilai Terendah',r.kategori_terendah?`${escapeHtml(r.kategori_terendah.kategori)} (${r.kategori_terendah.nilai})`:'-'] ];
    const batch=d.grafik_batch||[]; const maxBatch=Math.max(1,...batch.map(x=>x.jumlah||0));
    const colors={N4:'#2867b2',A2:'#2e9275',A1:'#d49b36','Belum Bersertifikat':'#8b98a8',Lainnya:'#8b6bb1'};
    const cert=(d.grafik_sertifikat||[]).filter(x=>x.jumlah>0); const totalCert=cert.reduce((a,x)=>a+x.jumlah,0);
    let cursor=0; const stops=cert.map(x=>{const from=cursor;cursor+=totalCert?x.jumlah/totalCert*100:0;return `${colors[x.kategori]||'#8b98a8'} ${from}% ${cursor}%`;}).join(',');
    el.innerHTML=`<style>
      .ymg-kpi-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:9px;margin:12px 0 16px}.ymg-kpi{padding:12px;border:1px solid #dce5ef;border-radius:10px;background:#f8fafc;min-width:0}.ymg-kpi small{display:block;color:#63758a;font-size:12px;min-height:28px}.ymg-kpi strong{font-size:22px;overflow-wrap:anywhere}.ymg-dash-charts{display:grid;grid-template-columns:1.3fr 1fr;gap:14px;margin:12px 0}.ymg-chart-card{border:1px solid #dce5ef;border-radius:12px;padding:14px;min-width:0}.ymg-chart-card h3{margin:0 0 12px;font-size:16px}.ymg-batch-row{display:grid;grid-template-columns:76px 1fr 32px;gap:8px;align-items:center;margin:10px 0;font-size:12px}.ymg-batch-stack{height:15px;border-radius:8px;overflow:hidden;background:#edf1f5;display:flex}.ymg-batch-stack span{height:100%}.ymg-legend{display:flex;flex-wrap:wrap;gap:8px 12px;font-size:11px;margin-top:10px}.ymg-legend i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px}.ymg-cert-wrap{display:flex;align-items:center;gap:16px;flex-wrap:wrap}.ymg-donut{width:138px;height:138px;border-radius:50%;background:conic-gradient(${stops||'#e5eaf0 0 100%'});position:relative;flex:0 0 auto}.ymg-donut:after{content:'${totalCert}';position:absolute;inset:28px;border-radius:50%;background:white;display:grid;place-items:center;font-size:22px;font-weight:700;color:#24384d}.ymg-cert-list{display:grid;gap:7px;font-size:12px}.ymg-activity{margin-top:12px}.ymg-activity .bank-table{min-width:600px}@media(max-width:950px){.ymg-kpi-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:650px){.ymg-kpi-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ymg-dash-charts{grid-template-columns:1fr}}
    </style>
    <h2>Ringkasan Dashboard</h2><div class="ymg-kpi-grid">${cards.map(c=>`<div class="ymg-kpi"><small>${c[0]}</small><strong>${c[1]??0}</strong></div>`).join('')}</div>
    <div class="ymg-dash-charts"><section class="ymg-chart-card"><h3>Jumlah Siswa per Batch</h3>${batch.length?batch.map(x=>`<div class="ymg-batch-row"><b>${escapeHtml(x.batch)}</b><div class="ymg-batch-stack"><span title="Pria ${x.pria}" style="width:${x.jumlah?x.pria/x.jumlah*100:0}%;background:#3977b9"></span><span title="Wanita ${x.wanita}" style="width:${x.jumlah?x.wanita/x.jumlah*100:0}%;background:#d47a9b"></span></div><b>${x.jumlah}</b></div>`).join(''):'<p>Belum ada data batch dan gender.</p>'}<div class="ymg-legend"><span><i style="background:#3977b9"></i>Pria</span><span><i style="background:#d47a9b"></i>Wanita</span></div></section>
    <section class="ymg-chart-card"><h3>Sertifikat Bahasa Jepang</h3><div class="ymg-cert-wrap"><div class="ymg-donut"></div><div class="ymg-cert-list">${(d.grafik_sertifikat||[]).map(x=>`<span><i style="background:${colors[x.kategori]||'#8b98a8'}"></i>${escapeHtml(x.kategori)}: <b>${x.jumlah}</b></span>`).join('')}</div></div>${d.data_siswa_error?`<small style="color:#a35b17">Data Siswa belum tersambung: ${escapeHtml(d.data_siswa_error)}</small>`:''}</section></div>
    <section class="ymg-activity"><h3>10 Aktivitas Terakhir</h3><div style="overflow:auto"><table class="bank-table"><thead><tr><th>Siswa</th><th>Ujian</th><th>Waktu</th><th>Nilai</th><th>Status</th></tr></thead><tbody>${(d.aktivitas||[]).map(x=>`<tr><td>${escapeHtml(x.nama)}</td><td>${escapeHtml(x.ujian_id)}</td><td>${escapeHtml(x.waktu?new Date(x.waktu).toLocaleString('id-ID'):'-')}</td><td>${escapeHtml(x.nilai)}</td><td>${escapeHtml(x.status)}</td></tr>`).join('')||'<tr><td colspan="5">Belum ada aktivitas ujian.</td></tr>'}</tbody></table></div></section>`;
  } catch(e) { el.innerHTML=`<h2>Ringkasan Dashboard</h2><p style="color:#b83232">Gagal memuat dashboard: ${escapeHtml(e.message)}</p>`; }
}

async function terapkanFilterBankSoal() {
  filterBankSoal = {
    q: document.getElementById('bankCari')?.value.trim() || '',
    kategori: document.getElementById('bankKategori')?.value || '',
    bab: document.getElementById('bankBab')?.value || '',
    level: '',
    status: document.getElementById('bankStatus')?.value || 'semua'
  };
  await muatBankSoal(1);
}

async function muatBankSoal(page=1) {
  halamanBankSoal = page;
  const pesanEl = document.getElementById('bankSoalPesan');
  if (pesanEl) pesanEl.textContent = 'Memuat bank soal...';
  try {
    const params = new URLSearchParams({...filterBankSoal,page:String(page),pageSize:'25'});
    const data = await api('/admin/bank-soal?' + params.toString());
    const kategoriEl = document.getElementById('bankKategori');
    if (kategoriEl) {
      const selected = filterBankSoal.kategori;
      kategoriEl.innerHTML = '<option value="">Semua kategori</option>' + (data.categories||[]).map(x=>`<option value="${escapeHtml(x)}" ${x.toLowerCase()===selected.toLowerCase()?'selected':''}>${escapeHtml(x)}</option>`).join('');
    }
    const tbody = document.getElementById('bankSoalRows');
    if (tbody) tbody.innerHTML = (data.rows||[]).map(x=>`<tr><td>${escapeHtml(x.id)}</td><td>${escapeHtml(x.kategori)}<br><small>Bab ${escapeHtml(x.bab)} · ${escapeHtml(x.level||'')}</small></td><td>${escapeHtml(x.soal).slice(0,220)}${String(x.soal||'').length>220?'…':''}</td><td>${x.aktif?'<b style="color:#16803d">Aktif</b>':'<b style="color:#bd3030">Nonaktif</b>'}</td><td><button class="admin-btn" onclick="editBankSoal('${encodeURIComponent(x.id)}')">Edit</button> <button class="admin-btn ${x.aktif?'danger':'secondary'}" onclick="ubahStatusBankSoal('${encodeURIComponent(x.id)}',${!x.aktif})">${x.aktif?'Nonaktifkan':'Aktifkan'}</button></td></tr>`).join('') || '<tr><td colspan="5">Belum ada soal yang cocok.</td></tr>';
    const paging = document.getElementById('bankSoalPaging');
    if (paging) paging.innerHTML = `<span>${data.total} soal · Halaman ${data.page} dari ${data.pages}</span><div><button class="admin-btn secondary" ${page<=1?'disabled':''} onclick="muatBankSoal(${page-1})">Sebelumnya</button> <button class="admin-btn secondary" ${page>=data.pages?'disabled':''} onclick="muatBankSoal(${page+1})">Berikutnya</button></div>`;
    if (pesanEl) pesanEl.textContent = 'Bank soal berhasil dimuat.';
  } catch(e) { if (pesanEl) pesanEl.textContent = 'Gagal memuat bank soal: ' + e.message; }
}

async function editBankSoal(idEncoded) {
  try { const d=await api('/admin/bank-soal/detail?id='+idEncoded); formBankSoal(d.row); }
  catch(e){ alert('Gagal membuka soal: '+e.message); }
}

function formBankSoal(row={}) {
  const edit=Boolean(row.id);
  const app=document.getElementById('app');
  const old=document.getElementById('bankSoalModal'); if(old) old.remove();
  const modal=document.createElement('div'); modal.id='bankSoalModal'; modal.className='admin-modal';
  modal.innerHTML=`<div><div style="display:flex;justify-content:space-between;align-items:center"><h2>${edit?'Edit Soal':'Tambah Soal'}</h2><button class="admin-btn secondary" onclick="document.getElementById('bankSoalModal').remove()">Tutup</button></div><form id="formBankSoal" class="bank-form">
    <label>ID ${edit?'(tetap)':'(dibuat otomatis)'}<input name="id" value="${escapeHtml(row.id||'')}" readonly placeholder="Otomatis"></label>
    <label>Kategori<select name="kategori" required>${['MOJI','GOI','BUNPOU','KAIWA','DOKKAI','CHOUKAI'].map(x=>`<option ${String(row.kategori||'').toUpperCase()===x?'selected':''}>${x}</option>`).join('')}</select></label>
    <label>Bab<input name="bab" type="number" min="1" max="30" required value="${escapeHtml(row.bab||1)}"></label>
    <label>Level<input name="level" required value="${escapeHtml(row.level||'N5')}" placeholder="N5 / N4 / A2"></label>
    <label class="wide">Soal<textarea name="soal" required>${escapeHtml(row.soal||'')}</textarea></label>
    ${['a','b','c','d'].map((x,i)=>`<label>Pilihan ${x.toUpperCase()}<input name="${x}" required value="${escapeHtml(row[x]||'')}"></label>`).join('')}
    <label>Kunci Jawaban<select name="jawaban" required>${['A','B','C','D'].map(x=>`<option ${String(row.jawaban||'').toUpperCase()===x?'selected':''}>${x}</option>`).join('')}</select></label>
    <label>Point<input name="point" type="number" min="0.01" step="0.01" value="${escapeHtml(row.point??1)}"></label>
    <label class="wide">URL Audio (opsional)<input name="audio" type="url" value="${escapeHtml(row.audio||'')}"></label>
    <label class="wide">Pembahasan<textarea name="pembahasan">${escapeHtml(row.pembahasan||'')}</textarea></label>
    <label><span><input name="aktif" type="checkbox" ${row.aktif===false?'':'checked'}> Aktif</span></label>
    <div class="wide" style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="admin-btn secondary" onclick="document.getElementById('bankSoalModal').remove()">Batal</button><button class="admin-btn" type="submit">Simpan Soal</button></div><p id="bankSoalFormMsg" class="wide"></p>
  </form></div>`;
  app.appendChild(modal);
  modal.querySelector('form').addEventListener('submit',simpanFormBankSoal);
}

async function simpanFormBankSoal(event) {
  event.preventDefault();
  const form=event.currentTarget; const fd=new FormData(form); const payload=Object.fromEntries(fd.entries());
  payload.aktif=form.elements.aktif.checked; payload.bab=Number(payload.bab); payload.point=Number(payload.point);
  const btn=form.querySelector('button[type=submit]'); const msg=document.getElementById('bankSoalFormMsg');
  btn.disabled=true; btn.textContent='Menyimpan...';
  try { const result=await api('/admin/bank-soal',{method:'POST',body:JSON.stringify(payload)}); msg.textContent=result.message||'Soal tersimpan.'; msg.style.color='#16803d'; await muatBankSoal(halamanBankSoal); setTimeout(()=>document.getElementById('bankSoalModal')?.remove(),500); }
  catch(e){msg.textContent=e.message;msg.style.color='#bd3030';btn.disabled=false;btn.textContent='Simpan Soal';}
}

async function ubahStatusBankSoal(idEncoded,aktif) {
  if(!confirm(aktif?'Aktifkan soal ini?':'Nonaktifkan soal ini?'))return;
  try { await api('/admin/bank-soal/status',{method:'PATCH',body:JSON.stringify({id:decodeURIComponent(idEncoded),aktif})}); await muatBankSoal(halamanBankSoal); }
  catch(e){alert('Status soal gagal diubah: '+e.message);}
}

function keluar() {
  passwordAwal = '';
  localStorage.removeItem('ymgc_access_token');
  localStorage.removeItem('ymgc_user');
  location.reload();
}

function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}
