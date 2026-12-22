import { nilaiUjian } from './exam-core.js';
import { normalisasiMingguan, normalisasiIdentitas, ringkasanRaport } from './report-core.js';

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store'
};

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...extra }
  });

const fail = (message, status = 400) =>
  json({ error: message }, status);

function envCheck(env) {
  for (const k of [
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY'
  ]) {
    if (!env[k]) throw new Error(`Secret ${k} belum disetel.`);
  }
}

function cleanBase(url) {
  return url.replace(/\/+$/, '');
}

// ============================================================
// DATABASE YMGC LEARNING
// ============================================================

async function db(env, path, method = 'GET', body) {
  const res = await fetch(
    `${cleanBase(env.SUPABASE_URL)}/rest/v1/${path}`,
    {
      method,
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        'Content-Type': 'application/json',
        'User-Agent': 'ymgc-learning-migration/1.0',
        Prefer: 'return=representation'
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    }
  );

  const txt = await res.text();
  let data;

  try {
    data = txt ? JSON.parse(txt) : null;
  } catch {
    data = txt;
  }

  if (!res.ok) {
    throw new Error(
      data?.message || data?.hint || `Database error ${res.status}`
    );
  }

  return data;
}

// ============================================================
// DATABASE DATA SISWA - HANYA BACA
// ============================================================

function dataSiswaEnvCheck(env) {
  if (!env.DATA_SISWA_SUPABASE_URL) {
    throw new Error('Secret DATA_SISWA_SUPABASE_URL belum disetel.');
  }

  if (!env.DATA_SISWA_SERVICE_ROLE_KEY) {
    throw new Error('Secret DATA_SISWA_SERVICE_ROLE_KEY belum disetel.');
  }
}

async function dbDataSiswa(env, path) {
  dataSiswaEnvCheck(env);

  const res = await fetch(
    `${cleanBase(env.DATA_SISWA_SUPABASE_URL)}/rest/v1/${path}`,
    {
      method: 'GET',
      headers: {
        apikey: env.DATA_SISWA_SERVICE_ROLE_KEY,
        'Content-Type': 'application/json',
        'User-Agent': 'ymgc-learning-migration/1.0'
      }
    }
  );

  const txt = await res.text();
  let data;

  try {
    data = txt ? JSON.parse(txt) : null;
  } catch {
    data = txt;
  }

  if (!res.ok) {
    throw new Error(
      data?.message || data?.hint || `Data Siswa error ${res.status}`
    );
  }

  return data;
}

// ============================================================
// PENGAMAN OPERASI ADMIN
// ============================================================

function checkSyncSecret(request, env) {
  if (!env.SYNC_SECRET) {
    throw new Error('Secret SYNC_SECRET belum disetel.');
  }

  const supplied = request.headers.get('x-sync-secret') || '';

  if (supplied !== env.SYNC_SECRET) {
    throw new Error('Akses pemeriksaan ditolak.');
  }
}

// ============================================================
// PREVIEW SINKRONISASI SISWA
// ============================================================

async function previewSiswa(env) {
  const sumber = await dbDataSiswa(
    env,
    'siswa?select=id,nis,nama,batch&order=id.asc'
  );

  const tujuan = await db(
    env,
    'peserta?select=id,source_siswa_id,login_id,nama,kelas&limit=2000'
  );

  const sourceIds = new Set();
  const loginIds = new Set();
  const duplicateSource = new Set();
  const duplicateLogin = new Set();

  for (const row of sumber) {
    const sourceId = String(row.id ?? '');
    const loginId = String(row.nis ?? '').trim();

    if (sourceId) {
      if (sourceIds.has(sourceId)) duplicateSource.add(sourceId);
      sourceIds.add(sourceId);
    }

    if (loginId) {
      if (loginIds.has(loginId)) duplicateLogin.add(loginId);
      loginIds.add(loginId);
    }
  }

  const targetBySource = new Map();
  const targetByLogin = new Map();

  for (const row of tujuan) {
    if (row.source_siswa_id !== null) {
      targetBySource.set(String(row.source_siswa_id), row);
    }

    if (row.login_id) {
      targetByLogin.set(String(row.login_id), row);
    }
  }

  let tambah = 0;
  let perbarui = 0;
  let sudahSesuai = 0;
  let konflik = 0;

  const hasil = sumber.map(row => {
    const sourceId = String(row.id ?? '');
    const loginId = String(row.nis ?? '').trim();
    const nama = String(row.nama ?? '').trim();
    const kelas = row.batch == null ? '' : String(row.batch);

    let action = 'TAMBAH';
    let catatan = 'Belum ada di YMGC Learning.';

    if (!sourceId || !loginId || !nama) {
      action = 'KONFLIK';
      catatan = 'ID, NIS, atau nama kosong.';
    } else if (
      duplicateSource.has(sourceId) ||
      duplicateLogin.has(loginId)
    ) {
      action = 'KONFLIK';
      catatan = 'ID sumber atau NIS ganda di Data Siswa.';
    } else {
      const existing = targetBySource.get(sourceId);
      const loginOwner = targetByLogin.get(loginId);

      if (existing) {
        if (loginOwner && loginOwner.id !== existing.id) {
          action = 'KONFLIK';
          catatan = 'NIS sudah digunakan siswa lain.';
        } else if (
          String(existing.login_id ?? '') !== loginId ||
          String(existing.nama ?? '') !== nama ||
          String(existing.kelas ?? '') !== kelas
        ) {
          action = 'PERBARUI';
          catatan = 'Terdapat perubahan data.';
        } else {
          action = 'SESUAI';
          catatan = 'Data sudah sesuai.';
        }
      } else if (loginOwner) {
        action = 'KONFLIK';
        catatan = 'NIS digunakan akun tanpa ID sumber yang sama.';
      }
    }

    if (action === 'TAMBAH') tambah++;
    if (action === 'PERBARUI') perbarui++;
    if (action === 'SESUAI') sudahSesuai++;
    if (action === 'KONFLIK') konflik++;

    return {
      source_siswa_id: sourceId,
      login_id: loginId,
      nama,
      kelas,
      action,
      catatan
    };
  });

  return {
    ok: true,
    mode: 'PREVIEW',
    message: 'Pemeriksaan selesai. Belum ada data yang diubah.',
    total_sumber: sumber.length,
    total_peserta: tujuan.length,
    rencana: {
      tambah,
      perbarui,
      sudah_sesuai: sudahSesuai,
      konflik
    },
    aman_untuk_disinkronkan: konflik === 0,
    data: hasil
  };
}

// ============================================================
// SINKRONISASI SISWA
// ============================================================

async function syncSiswa(env) {
  const preview = await previewSiswa(env);

  if (!preview.aman_untuk_disinkronkan) {
    return {
      ok: false,
      message: 'Sinkronisasi dibatalkan karena ditemukan konflik.',
      rencana: preview.rencana
    };
  }

  let ditambahkan = 0;
  let diperbarui = 0;
  let dilewati = 0;
  const gagal = [];

  for (const item of preview.data) {
    try {
      if (item.action === 'SESUAI') {
        dilewati++;
        continue;
      }

      const sourceId = Number(item.source_siswa_id);

      if (!Number.isSafeInteger(sourceId)) {
        throw new Error('ID sumber tidak valid.');
      }

      if (item.action === 'TAMBAH') {
        await db(env, 'peserta', 'POST', {
          source_siswa_id: sourceId,
          login_id: item.login_id,
          nama: item.nama,
          kelas: item.kelas,
          status: 'AKTIF',
          akses_learning: true,
          wajib_ganti_password: true
        });

        ditambahkan++;
      } else if (item.action === 'PERBARUI') {
        await db(
          env,
          `peserta?source_siswa_id=eq.${sourceId}`,
          'PATCH',
          {
            login_id: item.login_id,
            nama: item.nama,
            kelas: item.kelas
          }
        );

        diperbarui++;
      }
    } catch (error) {
      gagal.push({
        source_siswa_id: item.source_siswa_id,
        login_id: item.login_id,
        message: error.message
      });
      break;
    }
  }

  return {
    ok: gagal.length === 0,
    message: gagal.length === 0
      ? 'Sinkronisasi selesai.'
      : 'Sinkronisasi berhenti karena terjadi kesalahan.',
    hasil: {
      ditambahkan,
      diperbarui,
      dilewati,
      gagal: gagal.length
    },
    detail_gagal: gagal
  };
}

// ============================================================
// SUPABASE AUTH ADMIN
// ============================================================

async function authAdminUser(env, id) {
  const r = await fetch(
    `${cleanBase(env.SUPABASE_URL)}/auth/v1/admin/users/${encodeURIComponent(id)}`,
    {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY
      }
    }
  );

  const d = await r.json().catch(() => ({}));

  if (!r.ok) {
    throw new Error(d.msg || d.message || 'Akun Auth tidak ditemukan.');
  }

  return d.user || d;
}

async function authAdminListUsers(env, page = 1) {
  const r = await fetch(
    `${cleanBase(env.SUPABASE_URL)}/auth/v1/admin/users?page=${page}&per_page=1000`,
    {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY
      }
    }
  );

  const d = await r.json().catch(() => ({}));

  if (!r.ok) {
    throw new Error(
      d.msg || d.message || 'Gagal membaca daftar akun Auth.'
    );
  }

  return Array.isArray(d) ? d : (d.users || []);
}

async function authAdminCreateUser(env, email, password, sourceId) {
  const r = await fetch(
    `${cleanBase(env.SUPABASE_URL)}/auth/v1/admin/users`,
    {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          role: 'siswa',
          source_siswa_id: String(sourceId)
        }
      })
    }
  );

  const d = await r.json().catch(() => ({}));

  if (!r.ok) {
    throw new Error(
      d.msg || d.message || d.error_description ||
      'Gagal membuat akun Auth.'
    );
  }

  return d.user || d;
}

// ============================================================
// IDENTITAS EMAIL INTERNAL
// ============================================================

function studentEmail(sourceId) {
  return `siswa-${sourceId}@example.com`;
}

// ============================================================
// PREVIEW PEMBUATAN AKUN AUTH - TANPA MENGUBAH DATA
// ============================================================

async function previewStudentAccounts(env) {
  const peserta = await db(
    env,
    'peserta?select=id,source_siswa_id,login_id,nama,auth_user_id,akses_learning,wajib_ganti_password&order=source_siswa_id.asc&limit=2000'
  );

  if (!peserta.length) {
    throw new Error('Belum ada data siswa di tabel peserta.');
  }

  // Periksa ID sumber dan Login ID yang ganda.
  const sourceCounts = new Map();
  const loginCounts = new Map();
  const linkedAuthCounts = new Map();

  for (const p of peserta) {
    const sid = String(p.source_siswa_id ?? '');
    const login = String(p.login_id ?? '').trim();

    sourceCounts.set(sid, (sourceCounts.get(sid) || 0) + 1);

    if (login) {
      loginCounts.set(login, (loginCounts.get(login) || 0) + 1);
    }

    if (p.auth_user_id) {
      const aid = String(p.auth_user_id);
      linkedAuthCounts.set(aid, (linkedAuthCounts.get(aid) || 0) + 1);
    }
  }

  // Baca daftar akun Auth tanpa membuat atau mengubah akun.
  const authUsers = [];

  for (let page = 1; page <= 100; page++) {
    const batch = await authAdminListUsers(env, page);
    authUsers.push(...batch);

    if (batch.length < 1000) break;
  }

  const authByEmail = new Map();
  const duplicateEmails = new Set();

  for (const user of authUsers) {
    if (!user.email) continue;

    const email = user.email.toLowerCase();

    if (authByEmail.has(email)) {
      duplicateEmails.add(email);
    } else {
      authByEmail.set(email, user);
    }
  }

  let perluDibuat = 0;
  let perluDitautkan = 0;
  let sudahTertaut = 0;
  let konflik = 0;

  const hasil = [];

  for (const p of peserta) {
    const sourceId = String(p.source_siswa_id ?? '');
    const loginId = String(p.login_id ?? '');
    const email = studentEmail(sourceId).toLowerCase();

    let action = 'BUAT_AKUN';
    let catatan = 'Belum ada akun Auth. Siap dibuat.';
    
    try {
      if (!sourceId || !Number.isSafeInteger(Number(sourceId))) {
        throw new Error('ID sumber tidak valid.');
      }

      if (!loginId.trim() || !String(p.nama || '').trim()) {
        throw new Error('Login ID atau nama kosong.');
      }

      if (sourceCounts.get(sourceId) > 1) {
        throw new Error('ID sumber siswa ganda.');
      }

      if (loginCounts.get(loginId) > 1) {
        throw new Error('Login ID ganda.');
      }

      if (
        p.auth_user_id &&
        linkedAuthCounts.get(String(p.auth_user_id)) > 1
      ) {
        throw new Error('Satu akun Auth tertaut ke lebih dari satu siswa.');
      }

      if (duplicateEmails.has(email)) {
        throw new Error('Email internal ditemukan lebih dari satu kali di Auth.');
      }

      if (p.auth_user_id) {
        const user = await authAdminUser(env, p.auth_user_id);

        if (String(user.email || '').toLowerCase() !== email) {
          throw new Error('Email akun Auth tidak cocok dengan ID sumber.');
        }

        const metadataId = user.user_metadata?.source_siswa_id;

        if (String(metadataId || '') !== sourceId) {
          throw new Error('ID sumber pada metadata akun Auth tidak cocok.');
        }

        action = 'SUDAH_TERTAUT';
        catatan = 'Akun Auth sudah tertaut dan cocok.';
      } else {
        const existing = authByEmail.get(email);

        if (existing) {
          const metadataId = existing.user_metadata?.source_siswa_id;

          if (String(metadataId || '') !== sourceId) {
            throw new Error('Email internal sudah digunakan akun lain.');
          }

          action = 'TAUTKAN_AKUN';
          catatan = 'Akun Auth sudah ada dan siap ditautkan.';
        }
      }
    } catch (error) {
      action = 'KONFLIK';
      catatan = error.message;
    }

    if (action === 'BUAT_AKUN') perluDibuat++;
    if (action === 'TAUTKAN_AKUN') perluDitautkan++;
    if (action === 'SUDAH_TERTAUT') sudahTertaut++;
    if (action === 'KONFLIK') konflik++;

    hasil.push({
      source_siswa_id: sourceId,
      login_id: loginId,
      nama: p.nama,
      email_internal: email,
      action,
      catatan
    });
  }

  return {
    ok: konflik === 0,
    mode: 'PREVIEW_AUTH',
    message: 'Pemeriksaan selesai. Tidak ada akun atau data yang diubah.',
    total_peserta: peserta.length,
    total_akun_auth: authUsers.length,
    rencana: {
      perlu_dibuat: perluDibuat,
      perlu_ditautkan: perluDitautkan,
      sudah_tertaut: sudahTertaut,
      konflik
    },
    aman_untuk_dibuat: konflik === 0,
    data: hasil
  };
}

// ============================================================
// PEMBUATAN DAN PENAUTAN AKUN 25 SISWA
// ============================================================

async function provisionStudentAccounts(env, sourceSiswaId) {
  const password = env.INITIAL_STUDENT_PASSWORD;

  if (!password || password.length < 6) {
    throw new Error(
  `Pemeriksaan password: tipe=${typeof password}, panjang=${password?.length ?? 0}`
);
  }

  const semuaPeserta = await db(
    env,
    'peserta?select=id,source_siswa_id,login_id,nama,auth_user_id,akses_learning,wajib_ganti_password&order=source_siswa_id.asc&limit=2000'
  );

  if (!semuaPeserta.length) {
    throw new Error('Belum ada data siswa di tabel peserta.');
  }

  if (!Number.isSafeInteger(Number(sourceSiswaId)) || Number(sourceSiswaId) <= 0) {
    throw new Error('ID sumber siswa tidak valid.');
  }

  const peserta = semuaPeserta.filter(
    p => String(p.source_siswa_id) === String(sourceSiswaId)
  );

  if (peserta.length !== 1) {
    throw new Error('Siswa tidak ditemukan atau ID sumber tidak unik.');
  }
  const tanpaId = peserta.filter(
    p => !Number.isSafeInteger(Number(p.source_siswa_id))
  );

  if (tanpaId.length) {
    throw new Error('Ada siswa yang belum memiliki ID sumber valid.');
  }

  // Ambil daftar akun Auth sekali untuk mencegah akun ganda
  // ketika proses sebelumnya terhenti setelah pembuatan akun.
  const authUsers = [];
  for (let page = 1; page <= 100; page++) {
    const batch = await authAdminListUsers(env, page);
    authUsers.push(...batch);
    if (batch.length < 1000) break;
  }

  const authByEmail = new Map(
    authUsers
      .filter(u => u.email)
      .map(u => [u.email.toLowerCase(), u])
  );

  let dibuat = 0;
  let ditautkan = 0;
  let sudahAda = 0;
  const gagal = [];

  for (const p of peserta) {
    const sourceId = String(p.source_siswa_id);
    const email = studentEmail(sourceId).toLowerCase();

    try {
      let authUser = null;

      if (p.auth_user_id) {
        authUser = await authAdminUser(env, p.auth_user_id);

        if (String(authUser.email || '').toLowerCase() !== email) {
          throw new Error(
            'Email akun Auth tidak cocok dengan ID sumber siswa.'
          );
        }

        sudahAda++;
      } else {
        authUser = authByEmail.get(email);

        if (authUser) {
          const metadataId =
            authUser.user_metadata?.source_siswa_id;

          if (String(metadataId || '') !== sourceId) {
            throw new Error(
              'Email internal sudah digunakan akun dengan ID sumber berbeda.'
            );
          }
        } else {
          authUser = await authAdminCreateUser(
            env,
            email,
            password,
            sourceId
          );

          if (!authUser.id) {
            throw new Error('Supabase tidak mengembalikan ID akun Auth.');
          }

          authByEmail.set(email, authUser);
          dibuat++;
        }

        const updated = await db(
          env,
          `peserta?id=eq.${encodeURIComponent(p.id)}`,
          'PATCH',
          {
            auth_user_id: authUser.id,
            wajib_ganti_password: true
          }
        );

        if (!Array.isArray(updated) || updated.length === 0) {
          throw new Error('Akun dibuat, tetapi gagal ditautkan ke peserta.');
        }

        ditautkan++;
      }
    } catch (error) {
      gagal.push({
        source_siswa_id: sourceId,
        login_id: p.login_id,
        message: error.message
      });
      break;
    }
  }

  return {
    ok: gagal.length === 0,
    message: gagal.length === 0
      ? 'Proses pembuatan akun selesai.'
      : 'Proses berhenti karena terjadi kesalahan. Jalankan ulang setelah diperiksa.',
    hasil: {
      total_peserta: peserta.length,
      akun_baru_dibuat: dibuat,
      akun_berhasil_ditautkan: ditautkan,
      akun_sudah_tertaut: sudahAda,
      gagal: gagal.length
    },
    detail_gagal: gagal
  };
}

// ============================================================
// LOGIN SUPABASE AUTH
// ============================================================

async function signIn(env, email, password) {
  const r = await fetch(
    `${cleanBase(env.SUPABASE_URL)}/auth/v1/token?grant_type=password`,
    {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email, password })
    }
  );

  const d = await r.json().catch(() => ({}));

  if (!r.ok) {
    throw new Error(
      d.msg || d.message || 'Login ID atau password salah.'
    );
  }

  return d;
}

// ============================================================
// LOGIN BERDASARKAN PEMETAAN AKUN
// ============================================================

async function loginByMapping(env, table, key, value, password) {
  const columns = table === 'peserta'
    ? 'id,auth_user_id,source_siswa_id,login_id,nama,kelas,akses_learning,wajib_ganti_password'
    : 'id,auth_user_id,username,role,aktif';

  const rows = await db(
    env,
    `${table}?select=${columns}&${key}=eq.${encodeURIComponent(value)}&limit=1`
  );

  const row = rows?.[0];

  if (!row) throw new Error('Akun tidak ditemukan.');

  if (table === 'peserta' && row.akses_learning !== true) {
    throw new Error('Akses belajar tidak aktif. Hubungi admin LPK.');
  }

  if (table === 'admin_akun' && row.aktif !== true) {
    throw new Error('Akun admin tidak aktif.');
  }

  if (!row.auth_user_id) {
    throw new Error('Akun belum ditautkan ke Supabase Auth.');
  }

  const authUser = await authAdminUser(env, row.auth_user_id);
  const email = authUser.email || authUser.user?.email;

  if (!email) {
    throw new Error('Email autentikasi akun tidak tersedia.');
  }

  const session = await signIn(env, email, password);

  if (session.user?.id !== row.auth_user_id) {
    throw new Error('Identitas akun tidak cocok.');
  }

  const user = table === 'peserta'
    ? {
        id: row.id,
        nama: row.nama || '',
        kelas: row.kelas || '',
        role: 'siswa',
        wajib_ganti_password: row.wajib_ganti_password === true
      }
    : {
        id: row.id,
        username: row.username,
        role: row.role
      };

  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_in: session.expires_in,
    token_type: session.token_type,
    user
  };
}

// ============================================================
// VALIDASI SESI
// ============================================================

async function verifyToken(env, request) {
  const token = (
    request.headers.get('authorization') || ''
  ).replace(/^Bearer\s+/i, '');

  if (!token) {
    throw new Error('Sesi tidak ditemukan. Silakan login kembali.');
  }

  const r = await fetch(
    `${cleanBase(env.SUPABASE_URL)}/auth/v1/user`,
    {
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`
      }
    }
  );

  const u = await r.json().catch(() => ({}));

  if (!r.ok || !u.id) {
    throw new Error('Sesi tidak valid atau sudah kedaluwarsa.');
  }

  const p = await db(
    env,
    `peserta?select=id,nama,kelas,akses_learning,wajib_ganti_password&auth_user_id=eq.${u.id}&limit=1`
  );

  if (p?.[0] && p[0].akses_learning === true) {
    return {
      id: p[0].id,
      nama: p[0].nama,
      kelas: p[0].kelas,
      role: 'siswa',
      wajib_ganti_password: p[0].wajib_ganti_password === true
    };
  }

  const a = await db(
    env,
    `admin_akun?select=id,username,role,aktif&auth_user_id=eq.${u.id}&limit=1`
  );

  if (a?.[0] && a[0].aktif === true) {
    return {
      id: a[0].id,
      username: a[0].username,
      role: a[0].role
    };
  }

  throw new Error('Akun tidak aktif atau tidak memiliki akses.');
}

// ============================================================
// ROUTER API
// ============================================================

async function route(request, env) {
  envCheck(env);

  const url = new URL(request.url);
  const path = url.pathname;

  // Preview pembuatan akun siswa - hanya membaca data.
  if (
    request.method === 'GET' &&
    path === '/api/admin/accounts-preview'
  ) {
    try {
      checkSyncSecret(request, env);
      const result = await previewStudentAccounts(env);

      return json(result, result.ok ? 200 : 409);
    } catch (error) {
      const status = error.message === 'Akses pemeriksaan ditolak.'
        ? 403
        : 500;

      return json({
        ok: false,
        message: error.message
      }, status);
    }
  }



  // Pembuatan satu akun siswa untuk pengujian.
  if (
    request.method === 'POST' &&
    path === '/api/admin/accounts-create'
  ) {
    try {
      checkSyncSecret(request, env);

      const body = await request.json().catch(() => ({}));
      const result = await provisionStudentAccounts(
        env,
        body.source_siswa_id
      );

      return json(result, result.ok ? 200 : 409);
    } catch (error) {
      const status = error.message === 'Akses pemeriksaan ditolak.'
        ? 403
        : 500;

      return json({
        ok: false,
        message: error.message
      }, status);
    }
  }

  // Sinkronisasi siswa.
  if (
    request.method === 'POST' &&
    path === '/api/admin/siswa-sync'
  ) {
    try {
      checkSyncSecret(request, env);
      const result = await syncSiswa(env);
      return json(result, result.ok ? 200 : 409);
    } catch (error) {
      const status = error.message === 'Akses pemeriksaan ditolak.'
        ? 403
        : 500;

      return json({
        ok: false,
        message: error.message
      }, status);
    }
  }

  // Preview sinkronisasi.
  if (
    request.method === 'GET' &&
    path === '/api/admin/siswa-preview'
  ) {
    try {
      checkSyncSecret(request, env);
      return json(await previewSiswa(env));
    } catch (error) {
      const status = error.message === 'Akses pemeriksaan ditolak.'
        ? 403
        : 500;

      return json({
        ok: false,
        message: error.message
      }, status);
    }
  }

  // Tes database YMGC Learning.
  if (request.method === 'GET' && path === '/api/db-test') {
    try {
      const rows = await db(env, 'peserta?select=id&limit=1');

      return json({
        ok: true,
        database: 'connected',
        table: 'peserta',
        message: 'Worker berhasil membaca tabel peserta.',
        rows_found: rows.length
      });
    } catch (error) {
      return json({
        ok: false,
        database: 'error',
        message: error.message
      }, 500);
    }
  }

  // Tes database Data Siswa.
  if (
    request.method === 'GET' &&
    path === '/api/data-siswa-test'
  ) {
    try {
      const rows = await dbDataSiswa(
        env,
        'siswa?select=id&limit=1'
      );

      return json({
        ok: true,
        database: 'connected',
        table: 'siswa',
        message: 'Worker berhasil membaca database Data Siswa.',
        sample_rows: rows.length
      });
    } catch (error) {
      return json({
        ok: false,
        database: 'error',
        message: error.message
      }, 500);
    }
  }

  // Health check.
  if (request.method === 'GET' && path === '/api/health') {
    return json({
      ok: true,
      service: 'YMGC Learning API',
      database: 'configured',
      message: 'Konfigurasi Supabase tersedia.'
    });
  }

  // Login siswa.
  if (request.method === 'POST' && path === '/api/auth/student') {
    const b = await request.json().catch(() => null);

    if (!b?.loginId || !b?.password) {
      return fail('Login ID dan password wajib diisi.');
    }

    try {
      return json(
        await loginByMapping(
          env,
          'peserta',
          'login_id',
          String(b.loginId).trim(),
          b.password
        )
      );
    } catch (e) {
      return fail(e.message, 401);
    }
  }
  // Ganti password pertama kali siswa.
  if (request.method === 'POST' && path === '/api/auth/change-password') {
    try {
      const user = await verifyToken(env, request);

      if (user.role !== 'siswa' || user.wajib_ganti_password !== true) {
        return fail('Akun tidak memerlukan penggantian password.');
      }

      const b = await request.json().catch(() => null);
      const passwordBaru = b?.passwordBaru;

      if (typeof passwordBaru !== 'string' || passwordBaru.length < 8) {
        return fail('Password baru minimal 8 karakter.');
      }

      const token = (request.headers.get('authorization') || '')
        .replace(/^Bearer\s+/i, '');

      const authRes = await fetch(
        `${cleanBase(env.SUPABASE_URL)}/auth/v1/user`,
        {
          headers: {
            apikey: env.SUPABASE_ANON_KEY,
            Authorization: `Bearer ${token}`
          }
        }
      );

      const authUser = await authRes.json().catch(() => ({}));

      if (!authRes.ok || !authUser.id) {
        return fail('Sesi tidak valid. Silakan login kembali.', 401);
      }

      const updateRes = await fetch(
        `${cleanBase(env.SUPABASE_URL)}/auth/v1/admin/users/${authUser.id}`,
        {
          method: 'PUT',
          headers: {
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ password: passwordBaru })
        }
      );

      if (!updateRes.ok) {
        const err = await updateRes.json().catch(() => ({}));
        throw new Error(err.message || 'Gagal mengganti password.');
      }

      await db(
        env,
        `peserta?id=eq.${encodeURIComponent(user.id)}`,
        'PATCH',
        { wajib_ganti_password: false }
      );

      return json({
        ok: true,
        message: 'Password berhasil diganti.'
      });

    } catch (e) {
      return fail(e.message, 400);
    }
  }
// Daftar ujian siswa.
if (request.method === 'GET' && path === '/api/student/exams') {
  try {
    const user = await verifyToken(env, request);

    if (user.role !== 'siswa') {
      return fail('Akses hanya untuk siswa.', 403);
    }

    const ujian = await db(
      env,
      'ujian?select=id,nama,status,max_bab,timer_menit,urutan&status=eq.AKTIF&order=urutan.asc'
    );

    return json({
      ok: true,
      ujian: ujian || []
    });
  } catch (e) {
    return fail(e.message, 401);
  }
}
// Memulihkan sesi ujian yang masih berlangsung setelah halaman dimuat ulang.
if (request.method === 'GET' && path === '/api/student/exams/active') {
  try {
    const user = await verifyToken(env, request);
    if (user.role !== 'siswa') return fail('Akses hanya untuk siswa.', 403);
    const sessions = await db(
      env,
      `sesi_ujian?select=id,ujian_id,mulai_at,deadline_at,status,jumlah_soal,jawaban,soal_snapshot&peserta_id=eq.${encodeURIComponent(user.id)}&status=eq.BERLANGSUNG&order=mulai_at.desc&limit=1`
    );
    if (!sessions?.length) return json({ ok: true, aktif: false });
    const sesi = sessions[0];
    const exams = await db(
      env,
      `ujian?select=id,nama,max_bab,timer_menit&id=eq.${encodeURIComponent(sesi.ujian_id)}&limit=1`
    );
    if (!exams?.length) return fail('Data ujian pada sesi aktif tidak ditemukan.', 409);
    const ujian = exams[0];
    const soal = Array.isArray(sesi.soal_snapshot) ? sesi.soal_snapshot : [];
    if (!soal.length) return fail('Snapshot soal sesi aktif tidak tersedia. Sesi perlu diperiksa admin.', 409);
    const sesiAman = { id: sesi.id, ujian_id: sesi.ujian_id, mulai_at: sesi.mulai_at, deadline_at: sesi.deadline_at, status: sesi.status, jumlah_soal: sesi.jumlah_soal, jawaban: sesi.jawaban || {} };
    return json({ ok: true, aktif: true, sesi: sesiAman, ujian, soal });
  } catch (e) {
    return fail(e.message, 401);
  }
}

// Memulai ujian siswa.
if (request.method === 'POST' && path === '/api/student/exams/start') {
  try {
    const user = await verifyToken(env, request);

    if (user.role !== 'siswa') {
      return fail('Akses hanya untuk siswa.', 403);
    }

    const b = await request.json().catch(() => null);
    const ujianId = String(b?.ujianId || '').trim();

    if (!ujianId) {
      return fail('Silakan pilih ujian terlebih dahulu.');
    }

    // Pastikan ujian tersedia dan aktif.
    const daftar = await db(
      env,
      `ujian?select=id,nama,max_bab,timer_menit,status&id=eq.${encodeURIComponent(ujianId)}&status=eq.AKTIF&limit=1`
    );

    if (!daftar?.length) {
      return fail('Ujian tidak ditemukan atau tidak aktif.');
    }

    const ujian = daftar[0];
    const durasiMenit = Number(ujian.timer_menit);
    const maxBab = Number(ujian.max_bab);
    if (!Number.isFinite(durasiMenit) || durasiMenit <= 0 || !Number.isFinite(maxBab) || maxBab <= 0) {
      return fail('Pengaturan durasi atau batas bab ujian belum valid. Hubungi admin.');
    }

    // Terapkan aturan riwayat ujian: siswa yang sudah lulus tidak mengulang,
    // sedangkan remedial baru tersedia setelah jeda 48 jam.
    const riwayat = await db(
      env,
      `hasil_ujian?select=status,waktu,tanggal_retest&peserta_id=eq.${encodeURIComponent(user.id)}&ujian_id=eq.${encodeURIComponent(ujian.id)}&order=waktu.desc&limit=1`
    );
    if (riwayat?.length) {
      const terakhir = riwayat[0];
      if (String(terakhir.status).toUpperCase() === 'LULUS') {
        return fail('Anda sudah lulus ujian ini.', 409);
      }
      if (String(terakhir.status).toUpperCase() === 'REMEDIAL') {
        const tersedia = terakhir.tanggal_retest
          ? new Date(terakhir.tanggal_retest).getTime()
          : new Date(terakhir.waktu).getTime() + 48 * 60 * 60 * 1000;
        if (Date.now() < tersedia) {
          return fail(`Remedial baru tersedia pada ${new Date(tersedia).toLocaleString('id-ID')}.`, 409);
        }
      }
    }

    // Cegah siswa memulai ujian baru ketika masih ada sesi berlangsung.
    const sesiAktif = await db(
      env,
      `sesi_ujian?select=id,ujian_id,deadline_at&peserta_id=eq.${user.id}&status=eq.BERLANGSUNG&limit=1`
    );

    if (sesiAktif?.length) {
      return fail('Masih ada sesi ujian yang berlangsung. Selesaikan sesi tersebut terlebih dahulu.');
    }

    // Ambil soal aktif sesuai batas bab.
    // Urutan soal dipertahankan, tidak diacak.
    const soal = await db(
      env,
      `soal?select=id,kategori,bab,level,soal,opsi_a,opsi_b,opsi_c,opsi_d,audio&aktif=eq.true&bab=lte.${maxBab}&order=bab.asc,id.asc`
    );

    if (!soal?.length) {
      return fail('Belum ada soal aktif untuk ujian ini.');
    }
    const idsSoal = soal.map(x => String(x.id));
    const kunci = await db(
      env,
      `soal_kunci?select=soal_id,jawaban&soal_id=in.(${idsSoal.map(encodeURIComponent).join(',')})`
    );
    if (!Array.isArray(kunci) || kunci.length !== idsSoal.length) {
      return fail('Bank soal belum memiliki kunci jawaban lengkap. Hubungi pengajar.');
    }

    const mulai = new Date();
    const deadline = new Date(
      mulai.getTime() + durasiMenit * 60 * 1000
    );

    // Buat sesi ujian.
    const hasil = await db(
      env,
      'sesi_ujian',
      'POST',
      {
        id: crypto.randomUUID(),
        peserta_id: user.id,
        ujian_id: ujian.id,
        mulai_at: mulai.toISOString(),
        deadline_at: deadline.toISOString(),
        status: 'BERLANGSUNG',
        jumlah_soal: soal.length,
        jawaban: {},
        soal_snapshot: soal,
        kunci_snapshot: kunci
      }
    );

    return json({
      ok: true,
      sesi: {
        id: hasil[0].id,
        ujian_id: hasil[0].ujian_id,
        mulai_at: hasil[0].mulai_at,
        deadline_at: hasil[0].deadline_at,
        status: hasil[0].status,
        jumlah_soal: hasil[0].jumlah_soal,
        jawaban: hasil[0].jawaban || {}
      },
      ujian: {
        id: ujian.id,
        nama: ujian.nama,
        timer_menit: ujian.timer_menit,
        max_bab: ujian.max_bab
      },
      soal
    });
  } catch (e) {
    return fail(e.message, 401);
  }
}


  // Simpan jawaban sementara pada sesi milik siswa yang sedang login.
  if (request.method === 'PATCH' && path === '/api/student/exams/answer') {
    try {
      const user = await verifyToken(env, request);
      if (user.role !== 'siswa') return fail('Akses hanya untuk siswa.', 403);
      const b = await request.json().catch(() => null);
      const sessionId = String(b?.sessionId || '').trim();
      const answers = b?.jawaban;
      if (!sessionId || !answers || typeof answers !== 'object' || Array.isArray(answers)) {
        return fail('ID sesi dan jawaban tidak valid.');
      }
      const sessions = await db(env, `sesi_ujian?select=id,peserta_id,status,deadline_at,jawaban&id=eq.${encodeURIComponent(sessionId)}&limit=1`);
      const session = sessions?.[0];
      if (!session || session.peserta_id !== user.id) return fail('Sesi ujian tidak ditemukan.', 404);
      if (session.status !== 'BERLANGSUNG') return fail('Sesi ujian sudah ditutup.', 409);
      if (Date.now() >= new Date(session.deadline_at).getTime()) return fail('Waktu ujian telah habis. Silakan kirim jawaban.', 409);
      const snapshot = Array.isArray(session.soal_snapshot) ? session.soal_snapshot : [];
      const validIds = new Set(snapshot.map(x => String(x.id)));
      const incoming = Object.entries(answers);
      if (!snapshot.length || incoming.some(([id, value]) =>
        !validIds.has(String(id)) || (value !== '' && !['A', 'B', 'C', 'D'].includes(String(value).toUpperCase()))
      )) {
        return fail('Ada jawaban dengan ID soal atau pilihan yang tidak valid.');
      }
      const merged = { ...(session.jawaban || {}) };
      for (const [id, value] of incoming) merged[id] = String(value || '').toUpperCase();
      await db(env, `sesi_ujian?id=eq.${encodeURIComponent(sessionId)}&peserta_id=eq.${encodeURIComponent(user.id)}`, 'PATCH', { jawaban: merged, updated_at: new Date().toISOString() });
      return json({ ok: true, tersimpan: Object.keys(merged).filter(id => merged[id]).length });
    } catch (e) { return fail(e.message, 400); }
  }

  // Penilaian dilakukan di server; browser tidak pernah mengirim kunci jawaban.
  if (request.method === 'POST' && path === '/api/student/exams/submit') {
    try {
      const user = await verifyToken(env, request);
      if (user.role !== 'siswa') return fail('Akses hanya untuk siswa.', 403);
      const b = await request.json().catch(() => null);
      const sessionId = String(b?.sessionId || '').trim();
      const sessions = await db(env, `sesi_ujian?select=id,peserta_id,ujian_id,status,mulai_at,deadline_at,jawaban,soal_snapshot,kunci_snapshot&id=eq.${encodeURIComponent(sessionId)}&limit=1`);
      const session = sessions?.[0];
      if (!session || session.peserta_id !== user.id) return fail('Sesi ujian tidak ditemukan.', 404);
      if (session.status !== 'BERLANGSUNG') return fail('Sesi ujian sudah pernah dikirim.', 409);
      const expired = Date.now() >= new Date(session.deadline_at).getTime();
      const soal = Array.isArray(session.soal_snapshot) ? session.soal_snapshot : [];
      const keys = Array.isArray(session.kunci_snapshot) ? session.kunci_snapshot : [];
      if (!soal.length || !keys.length) return fail('Snapshot soal atau kunci ujian tidak lengkap.', 409);
      const ids = soal.map(x => String(x.id));
      const saved = session.jawaban || {};
      const answers = ids.map(id => ({ id, jawaban: saved[id] || '' }));
      const result = nilaiUjian(answers, soal, keys);
      const inserted = await db(env, 'hasil_ujian', 'POST', {
        peserta_id: user.id, ujian_id: session.ujian_id, waktu: new Date().toISOString(),
        mulai_at: session.mulai_at, deadline_at: session.deadline_at, benar: result.benar, salah: result.salah,
        nilai: result.nilai, grade: result.grade, status: result.status, tanggal_retest: result.tanggal_retest
      });
      const hasilId = inserted?.[0]?.id;
      if (!hasilId) throw new Error('Hasil ujian tidak berhasil dibuat.');
      if (result.kategori.length) await db(env, 'hasil_kategori', 'POST', result.kategori.map(x => ({ hasil_id: hasilId, kategori: x.kategori, jumlah_soal: x.jumlah_soal, benar: x.benar, salah: x.salah, nilai: x.nilai })));
      await db(env, `sesi_ujian?id=eq.${encodeURIComponent(sessionId)}&peserta_id=eq.${encodeURIComponent(user.id)}`, 'PATCH', { status: 'SELESAI' });
      return json({ ok: true, hasil: { ...result, id: hasilId, jumlah_soal: answers.length, waktu_habis: expired } });
    } catch (e) { return fail(e.message, 400); }
  }

  // ============================================================
  // FLASHCARD SISWA DAN ADMIN/GURU
  // ============================================================
  if (request.method === 'GET' && path === '/api/student/flashcards') {
    try {
      const user = await verifyToken(env, request);
      if (user.role !== 'siswa') return fail('Akses hanya untuk siswa.', 403);
      const batasBab = Number(url.searchParams.get('maxBab') || 5);
      if (![5, 10, 15, 20, 25, 30].includes(batasBab)) return fail('Paket Flashcard tidak valid.');
      const rows = await db(env, `flashcard?select=id,jenis,bab,depan,cara_baca,romaji,arti,contoh,arti_contoh,catatan&status=eq.AKTIF&bab=gte.1&bab=lte.${batasBab}&order=bab.asc,id.asc&limit=5000`);
      return json({ ok: true, max_bab: batasBab, cards: rows || [] });
    } catch (e) { return fail(e.message, 400); }
  }

  if (request.method === 'GET' && path === '/api/admin/flashcards') {
    try {
      const user = await verifyToken(env, request);
      if (!['admin', 'guru'].includes(String(user.role).toLowerCase())) return fail('Akses hanya untuk Admin dan Guru.', 403);
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const jenis = (url.searchParams.get('jenis') || '').trim().toLowerCase();
      const bab = (url.searchParams.get('bab') || '').trim();
      const status = (url.searchParams.get('status') || '').trim().toUpperCase();
      const rows = await db(env, 'flashcard?select=id,jenis,bab,depan,cara_baca,romaji,arti,contoh,arti_contoh,catatan,status&order=bab.asc,id.asc&limit=5000');
      const filtered = (rows || []).filter(x => {
        const hay = [x.id,x.jenis,x.depan,x.cara_baca,x.romaji,x.arti,x.contoh,x.arti_contoh].join(' ').toLowerCase();
        return (!q || hay.includes(q)) && (!jenis || String(x.jenis).toLowerCase() === jenis) && (!bab || String(x.bab) === bab) && (!status || String(x.status).toUpperCase() === status);
      });
      const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
      const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize')) || 25));
      return json({ ok: true, rows: filtered.slice((page-1)*pageSize, page*pageSize), total: filtered.length, page, pages: Math.ceil(filtered.length/pageSize) });
    } catch (e) { return fail(e.message, 400); }
  }

  if (request.method === 'POST' && path === '/api/admin/flashcards') {
    try {
      const user = await verifyToken(env, request);
      if (!['admin', 'guru'].includes(String(user.role).toLowerCase())) return fail('Akses hanya untuk Admin dan Guru.', 403);
      const b = await request.json().catch(() => null);
      if (!b || typeof b !== 'object') return fail('Data Flashcard tidak valid.');
      const row = {
        id: String(b.id || '').trim(), jenis: String(b.jenis || '').trim(), bab: Number(b.bab),
        depan: String(b.depan || '').trim(), cara_baca: String(b.cara_baca || '').trim(),
        romaji: String(b.romaji || '').trim(), arti: String(b.arti || '').trim(),
        contoh: String(b.contoh || '').trim(), arti_contoh: String(b.arti_contoh || '').trim(),
        catatan: String(b.catatan || '').trim(), status: b.status === 'NONAKTIF' ? 'NONAKTIF' : 'AKTIF'
      };
      if (!row.id || !row.jenis || !row.depan) return fail('ID, Jenis, dan Depan wajib diisi.');
      if (!Number.isInteger(row.bab) || row.bab < 1 || row.bab > 30) return fail('Bab harus 1 sampai 30.');
      const exists = await db(env, `flashcard?select=id&id=eq.${encodeURIComponent(row.id)}&limit=1`);
      if (exists?.length) await db(env, `flashcard?id=eq.${encodeURIComponent(row.id)}`, 'PATCH', row);
      else await db(env, 'flashcard', 'POST', row);
      return json({ ok: true, message: exists?.length ? 'Flashcard diperbarui.' : 'Flashcard ditambahkan.' });
    } catch (e) { return fail(e.message, 400); }
  }

  if (request.method === 'PATCH' && path === '/api/admin/flashcards/status') {
    try {
      const user = await verifyToken(env, request);
      if (!['admin', 'guru'].includes(String(user.role).toLowerCase())) return fail('Akses hanya untuk Admin dan Guru.', 403);
      const b = await request.json().catch(() => null);
      if (!b?.id || !['AKTIF','NONAKTIF'].includes(b.status)) return fail('ID atau status tidak valid.');
      await db(env, `flashcard?id=eq.${encodeURIComponent(String(b.id))}`, 'PATCH', { status: b.status });
      return json({ ok: true, message: 'Status Flashcard diperbarui.' });
    } catch (e) { return fail(e.message, 400); }
  }

  if (request.method === 'GET' && path === '/api/admin/penempatan') {
    try {
      const user = await verifyToken(env, request);
      if (!['admin', 'guru'].includes(String(user.role).toLowerCase())) return fail('Akses hanya untuk Admin dan Guru.', 403);
      const rows = await db(env, 'penempatan?select=id,nama,jenis_kelamin,batch,perusahaan,jenis_kerja,tanggal_diterima,status_penempatan,lokasi,tanggal_berangkat&order=nama.asc&limit=5000');
      return json({ ok: true, rows: rows || [] });
    } catch (e) { return fail(e.message, 400); }
  }

  // ============================================================
  // RAPORT SISWA - DATA PENILAIAN DAN IDENTITAS
  // ============================================================
  if (request.method === 'GET' && path === '/api/admin/raport') {
    try {
      const user = await verifyToken(env, request);
      if (!['admin', 'guru'].includes(String(user.role).toLowerCase())) {
        return fail('Akses hanya untuk Admin dan Guru.', 403);
      }
      const pesertaId = String(url.searchParams.get('peserta_id') || '').trim();
      if (pesertaId) {
        const peserta = await db(env, `peserta?select=id,login_id,nama,kelas,status& id=eq.${encodeURIComponent(pesertaId)}&limit=1`.replace('& id=', '&id='));
        if (!peserta.length) return fail('Siswa tidak ditemukan.', 404);
        const [mingguan, identitas] = await Promise.all([
          db(env, `raport_mingguan?select=minggu,huruf_kosakata,percakapan,pendengaran,pemahaman_bacaan,absensi,tanggung_jawab,patuh_peraturan,sopan_santun,catatan&peserta_id=eq.${encodeURIComponent(pesertaId)}&order=minggu.asc`),
          db(env, `raport_identitas?select=periode_mulai,periode_selesai,wali_kelas,level_percakapan,komentar_percakapan&peserta_id=eq.${encodeURIComponent(pesertaId)}&limit=1`)
        ]);
        return json({ ok: true, peserta: peserta[0], identitas: identitas[0] || {}, minggu: ringkasanRaport(mingguan).weeks, ringkasan: ringkasanRaport(mingguan) });
      }
      const peserta = await db(env, 'peserta?select=id,login_id,nama,kelas,status&order=nama.asc&limit=5000');
      const records = await db(env, 'raport_mingguan?select=peserta_id,minggu&limit=50000');
      const counts = new Map();
      for (const row of records || []) counts.set(String(row.peserta_id), (counts.get(String(row.peserta_id)) || 0) + 1);
      return json({ ok: true, rows: (peserta || []).map(row => ({ ...row, minggu_terisi: counts.get(String(row.id)) || 0 })) });
    } catch (e) { return fail(e.message, 500); }
  }

  if (request.method === 'GET' && path === '/api/student/raport') {
    try {
      const user = await verifyToken(env, request);
      if (user.role !== 'siswa') return fail('Endpoint ini khusus siswa.', 403);
      const [mingguan, identitas] = await Promise.all([
        db(env, `raport_mingguan?select=minggu,huruf_kosakata,percakapan,pendengaran,pemahaman_bacaan,absensi,tanggung_jawab,patuh_peraturan,sopan_santun,catatan&peserta_id=eq.${encodeURIComponent(user.id)}&order=minggu.asc`),
        db(env, `raport_identitas?select=periode_mulai,periode_selesai,wali_kelas,level_percakapan,komentar_percakapan&peserta_id=eq.${encodeURIComponent(user.id)}&limit=1`)
      ]);
      return json({ ok: true, peserta: { id: user.id, nama: user.nama, kelas: user.kelas }, identitas: identitas[0] || {}, minggu: ringkasanRaport(mingguan).weeks, ringkasan: ringkasanRaport(mingguan) });
    } catch (e) { return fail(e.message, 500); }
  }

  if (request.method === 'POST' && path === '/api/admin/raport') {
    try {
      const user = await verifyToken(env, request);
      if (!['admin', 'guru'].includes(String(user.role).toLowerCase())) return fail('Akses hanya untuk Admin dan Guru.', 403);
      const body = await request.json().catch(() => null);
      const pesertaId = String(body?.peserta_id || '').trim();
      if (!pesertaId) return fail('Siswa raport wajib dipilih.');
      const peserta = await db(env, `peserta?select=id&id=eq.${encodeURIComponent(pesertaId)}&limit=1`);
      if (!peserta.length) return fail('Siswa tidak ditemukan.', 404);
      const identitas = normalisasiIdentitas(body.identitas || {});
      const minggu = Array.isArray(body.minggu) ? body.minggu.map(normalisasiMingguan) : [];
      const seen = new Set();
      for (const row of minggu) {
        if (seen.has(row.minggu)) return fail(`Data W${String(row.minggu).padStart(2, '0')} dikirim lebih dari satu kali.`);
        seen.add(row.minggu);
      }
      const oldIdentity = await db(env, `raport_identitas?select=peserta_id&peserta_id=eq.${encodeURIComponent(pesertaId)}&limit=1`);
      if (oldIdentity.length) await db(env, `raport_identitas?peserta_id=eq.${encodeURIComponent(pesertaId)}`, 'PATCH', { ...identitas, updated_at: new Date().toISOString() });
      else await db(env, 'raport_identitas', 'POST', { peserta_id: pesertaId, ...identitas });
      for (const row of minggu) {
        const old = await db(env, `raport_mingguan?select=id&peserta_id=eq.${encodeURIComponent(pesertaId)}&minggu=eq.${row.minggu}&limit=1`);
        const record = { ...row, peserta_id: pesertaId, updated_at: new Date().toISOString() };
        if (old.length) await db(env, `raport_mingguan?id=eq.${old[0].id}`, 'PATCH', record);
        else await db(env, 'raport_mingguan', 'POST', record);
      }
      const saved = await db(env, `raport_mingguan?select=minggu,huruf_kosakata,percakapan,pendengaran,pemahaman_bacaan,absensi,tanggung_jawab,patuh_peraturan,sopan_santun,catatan&peserta_id=eq.${encodeURIComponent(pesertaId)}&order=minggu.asc`);
      return json({ ok: true, message: 'Data raport berhasil disimpan.', ringkasan: ringkasanRaport(saved) });
    } catch (e) { return fail(e.message, 400); }
  }

  // ============================================================
  // DASHBOARD ADMIN/GURU - RINGKASAN HASIL UJIAN
  // ============================================================
  if (request.method === 'GET' && path === '/api/admin/dashboard') {
    try {
      const user = await verifyToken(env, request);
      if (!['admin', 'guru'].includes(String(user.role).toLowerCase())) {
        return fail('Akses hanya untuk Admin dan Guru.', 403);
      }

      const [peserta, hasil, kategori] = await Promise.all([
        db(env, 'peserta?select=id,nama,kelas,status,source_siswa_id&limit=5000'),
        db(env, 'hasil_ujian?select=id,peserta_id,waktu,nilai,status,ujian_id&order=waktu.desc&limit=10000'),
        db(env, 'hasil_kategori?select=hasil_id,kategori,jumlah_soal,benar&limit=50000')
      ]);

      let dataSiswa = [];
      let dataSiswaError = '';
      try {
        dataSiswa = await dbDataSiswa(env, 'siswa?select=id,nis,nama,batch,gender,n4&order=batch.asc&limit=10000');
      } catch (error) {
        dataSiswaError = error.message || 'Data Siswa belum dapat dibaca.';
      }

      const batchCounts = new Map();
      for (const siswa of dataSiswa || []) {
        if (siswa.batch == null || String(siswa.batch).trim() === '') continue;
        const batch = Number(siswa.batch);
        if (!Number.isFinite(batch)) continue;
        const item = batchCounts.get(batch) || { batch: `Batch ${batch}`, pria: 0, wanita: 0, jumlah: 0 };
        const gender = String(siswa.gender || '').trim().toUpperCase().replace(/[\s_-]+/g, '');
        if (['L', 'LAKILAKI', 'PRIA', 'MALE'].includes(gender)) item.pria++;
        else if (['P', 'PEREMPUAN', 'WANITA', 'FEMALE'].includes(gender)) item.wanita++;
        item.jumlah = item.pria + item.wanita;
        batchCounts.set(batch, item);
      }
      const grafikBatch = [...batchCounts.entries()].sort((a, b) => a[0] - b[0]).map(([, value]) => value);

      const sertifikatCounts = { N4: 0, A2: 0, A1: 0, 'Belum Bersertifikat': 0, Lainnya: 0 };
      for (const siswa of dataSiswa || []) {
        const sertifikat = String(siswa.n4 || '').trim().toUpperCase();
        if (!sertifikat) sertifikatCounts['Belum Bersertifikat']++;
        else if (Object.hasOwn(sertifikatCounts, sertifikat)) sertifikatCounts[sertifikat]++;
        else sertifikatCounts.Lainnya++;
      }
      const grafikSertifikat = Object.entries(sertifikatCounts).map(([kategori, jumlah]) => ({ kategori, jumlah }));

      const namaPeserta = new Map((peserta || []).map(x => [String(x.id), x.nama || 'Siswa']));
      const lulus = (hasil || []).filter(x => String(x.status).toUpperCase() === 'LULUS').length;
      const remedial = (hasil || []).filter(x => String(x.status).toUpperCase() === 'REMEDIAL').length;
      const rekapKategori = new Map();
      for (const row of kategori || []) {
        const key = String(row.kategori || 'Tanpa kategori');
        const old = rekapKategori.get(key) || { kategori: key, jumlah_soal: 0, benar: 0 };
        old.jumlah_soal += Number(row.jumlah_soal) || 0;
        old.benar += Number(row.benar) || 0;
        rekapKategori.set(key, old);
      }
      const kategoriNilai = [...rekapKategori.values()].map(x => ({
        ...x, nilai: x.jumlah_soal ? Math.round(x.benar / x.jumlah_soal * 100) : 0
      })).sort((a, b) => b.nilai - a.nilai);
      const aktivitas = (hasil || []).slice(0, 10).map(x => ({
        nama: namaPeserta.get(String(x.peserta_id)) || 'Siswa',
        ujian_id: x.ujian_id,
        waktu: x.waktu,
        nilai: x.nilai,
        status: x.status
      }));

      return json({
        ok: true,
        ringkasan: {
          total_siswa: (peserta || []).length,
          total_pengerjaan: (hasil || []).length,
          lulus,
          remedial,
          kategori_tertinggi: kategoriNilai[0] || null,
          kategori_terendah: kategoriNilai.length ? kategoriNilai[kategoriNilai.length - 1] : null
        },
        kategori: kategoriNilai,
        aktivitas,
        grafik_batch: grafikBatch,
        grafik_sertifikat: grafikSertifikat,
        total_siswa_data: (dataSiswa || []).length,
        data_siswa_error: dataSiswaError
      });
    } catch (e) {
      return fail(e.message, 500);
    }
  }

  // ============================================================
  // BANK SOAL - ADMIN DAN GURU
  // ============================================================

  // Daftar Bank Soal, pencarian, filter, dan pagination.
  if (request.method === 'GET' && path === '/api/admin/bank-soal') {
    try {
      const user = await verifyToken(env, request);

      if (!['admin', 'guru'].includes(String(user.role).toLowerCase())) {
        return fail('Akses hanya untuk Admin dan Guru.', 403);
      }

      const q = new URL(request.url);
      const cari = (q.searchParams.get('q') || '').trim().toLowerCase();
      const kategori = (q.searchParams.get('kategori') || '').trim().toLowerCase();
      const bab = (q.searchParams.get('bab') || '').trim();
      const level = (q.searchParams.get('level') || '').trim().toLowerCase();
      const status = (q.searchParams.get('status') || 'semua').toLowerCase();

      const page = Math.max(1, Number(q.searchParams.get('page')) || 1);
      const pageSize = Math.min(100, Math.max(10, Number(q.searchParams.get('pageSize')) || 25));

      const data = await db(
        env,
        'soal?select=id,kategori,bab,level,soal,opsi_a,opsi_b,opsi_c,opsi_d,audio,pembahasan,point,aktif'
      );

      const categories = [...new Set(
        data.map(x => String(x.kategori || '').trim()).filter(Boolean)
      )].sort();

      const levels = [...new Set(
        data.map(x => String(x.level || '').trim()).filter(Boolean)
      )].sort();

      let rows = data.filter(x => {
        const aktif = x.aktif === true;

        if (cari && ![
          x.id, x.kategori, x.bab, x.level, x.soal
        ].join(' ').toLowerCase().includes(cari)) return false;

        if (kategori && String(x.kategori || '').toLowerCase() !== kategori) return false;
        if (bab && String(x.bab) !== bab) return false;
        if (level && String(x.level || '').toLowerCase() !== level) return false;
        if (status === 'aktif' && !aktif) return false;
        if (status === 'nonaktif' && aktif) return false;

        return true;
      });

      // ID numerik diurutkan menurun; ID SOAL- berada di depan.
      rows.sort((a, b) => {
        const ai = String(a.id);
        const bi = String(b.id);
        const an = Number(ai);
        const bn = Number(bi);
        const aNumeric = Number.isFinite(an) && ai !== '';
        const bNumeric = Number.isFinite(bn) && bi !== '';

        if (aNumeric && bNumeric) return bn - an;
        if (!aNumeric && bNumeric) return -1;
        if (aNumeric && !bNumeric) return 1;
        return bi.localeCompare(ai);
      });

      const total = rows.length;
      const start = (page - 1) * pageSize;

      return json({
        ok: true,
        rows: rows.slice(start, start + pageSize).map(x => ({
          id: x.id,
          kategori: x.kategori,
          bab: x.bab,
          level: x.level,
          soal: x.soal,
          aktif: x.aktif === true
        })),
        total,
        page,
        pageSize,
        pages: Math.max(1, Math.ceil(total / pageSize)),
        categories,
        levels
      });
    } catch (e) {
      return fail(e.message, 401);
    }
  }

  // Detail satu soal beserta kunci jawabannya.
  if (request.method === 'GET' && path === '/api/admin/bank-soal/detail') {
    try {
      const user = await verifyToken(env, request);

      if (!['admin', 'guru'].includes(String(user.role).toLowerCase())) {
        return fail('Akses hanya untuk Admin dan Guru.', 403);
      }

      const id = new URL(request.url).searchParams.get('id');

      if (!id) return fail('ID soal tidak ditemukan.');

      const soal = await db(
        env,
        `soal?select=*&id=eq.${encodeURIComponent(id)}&limit=1`
      );

      if (!soal.length) return fail('Data soal tidak ditemukan.', 404);

      const kunci = await db(
        env,
        `soal_kunci?select=jawaban&soal_id=eq.${encodeURIComponent(id)}&limit=1`
      );

      const x = soal[0];

      return json({
        ok: true,
        row: {
          id: x.id,
          kategori: x.kategori,
          bab: x.bab,
          level: x.level,
          soal: x.soal,
          a: x.opsi_a,
          b: x.opsi_b,
          c: x.opsi_c,
          d: x.opsi_d,
          jawaban: kunci[0]?.jawaban || '',
          audio: x.audio || '',
          pembahasan: x.pembahasan || '',
          point: x.point ?? 1,
          aktif: x.aktif === true
        }
      });
    } catch (e) {
      return fail(e.message, 401);
    }
  }

  // Tambah atau perbarui soal.
  if (request.method === 'POST' && path === '/api/admin/bank-soal') {
    try {
      const user = await verifyToken(env, request);

      if (!['admin', 'guru'].includes(String(user.role).toLowerCase())) {
        return fail('Akses hanya untuk Admin dan Guru.', 403);
      }

      const b = await request.json().catch(() => null);
      if (!b) return fail('Data soal kosong.');

      const kategori = String(b.kategori || '').trim();
      const bab = Number(b.bab);
      const level = String(b.level || '').trim();
      const soalText = String(b.soal || '').trim();

      const opsi = [
        b.a, b.b, b.c, b.d
      ].map(v => String(v || '').trim());

      const jawaban = String(b.jawaban || '').trim().toUpperCase();
      const point = b.point === '' || b.point == null ? 1 : Number(b.point);

      if (!kategori || !b.bab || !Number.isInteger(bab) || !level || !soalText || opsi.some(v => !v)) {
        return fail('Kategori, Bab, Level, soal, dan pilihan A-D wajib diisi.');
      }

      if (!['A', 'B', 'C', 'D'].includes(jawaban)) {
        return fail('Kunci jawaban harus A, B, C, atau D.');
      }

      if (!Number.isFinite(point) || point <= 0) {
        return fail('Point harus berupa angka lebih dari 0.');
      }

      let id = String(b.id || '').trim();
      const edit = Boolean(id);

      if (edit) {
        const existing = await db(
          env,
          `soal?select=id&id=eq.${encodeURIComponent(id)}&limit=1`
        );

        if (!existing.length) return fail('Data soal tidak ditemukan.', 404);
      } else {
        id = 'SOAL-' + crypto.randomUUID().slice(0, 8).toUpperCase();
      }

      const record = {
        kategori,
        bab,
        level,
        soal: soalText,
        opsi_a: opsi[0],
        opsi_b: opsi[1],
        opsi_c: opsi[2],
        opsi_d: opsi[3],
        audio: String(b.audio || '').trim() || null,
        pembahasan: String(b.pembahasan || '').trim() || null,
        point,
        aktif: b.aktif !== false
      };

      if (edit) {
        await db(
          env,
          `soal?id=eq.${encodeURIComponent(id)}`,
          'PATCH',
          record
        );
      } else {
        await db(
          env,
          'soal',
          'POST',
          { id, ...record }
        );
      }

      // Sinkronisasi kunci jawaban di tabel terpisah.
      const existingKey = await db(
        env,
        `soal_kunci?select=soal_id&soal_id=eq.${encodeURIComponent(id)}&limit=1`
      );

      if (existingKey.length) {
        await db(
          env,
          `soal_kunci?soal_id=eq.${encodeURIComponent(id)}`,
          'PATCH',
          { jawaban }
        );
      } else {
        await db(
          env,
          'soal_kunci',
          'POST',
          { soal_id: id, jawaban }
        );
      }

      return json({
        ok: true,
        id,
        message: edit ? 'Soal berhasil diperbarui.' : 'Soal berhasil ditambahkan.'
      });
    } catch (e) {
      return fail(e.message, 400);
    }
  }

  // Mengaktifkan atau menonaktifkan soal.
  if (request.method === 'PATCH' && path === '/api/admin/bank-soal/status') {
    try {
      const user = await verifyToken(env, request);

      if (!['admin', 'guru'].includes(String(user.role).toLowerCase())) {
        return fail('Akses hanya untuk Admin dan Guru.', 403);
      }

      const b = await request.json().catch(() => null);
      const id = String(b?.id || '').trim();

      if (!id || typeof b.aktif !== 'boolean') {
        return fail('ID soal dan status wajib diisi.');
      }

      const existing = await db(
        env,
        `soal?select=id&id=eq.${encodeURIComponent(id)}&limit=1`
      );

      if (!existing.length) return fail('Data soal tidak ditemukan.', 404);

      await db(
        env,
        `soal?id=eq.${encodeURIComponent(id)}`,
        'PATCH',
        { aktif: b.aktif }
      );

      return json({
        ok: true,
        message: b.aktif ? 'Soal diaktifkan.' : 'Soal dinonaktifkan.'
      });
    } catch (e) {
      return fail(e.message, 400);
    }
  }

  // Login admin.  
if (request.method === 'POST' && path === '/api/auth/admin') {
    const b = await request.json().catch(() => null);

    if (!b?.username || !b?.password) {
      return fail('Username dan password wajib diisi.');
    }

    try {
      return json(
        await loginByMapping(
          env,
          'admin_akun',
          'username',
          String(b.username).trim(),
          b.password
        )
      );
    } catch (e) {
      return fail(e.message, 401);
    }
  }

  // Validasi sesi.
  if (request.method === 'GET' && path === '/api/auth/me') {
    try {
      return json({
        user: await verifyToken(env, request)
      });
    } catch (e) {
      return fail(e.message, 401);
    }
  }

  return fail('Endpoint belum tersedia pada tahap fondasi migrasi.', 404);
}

// ============================================================
// ENTRY POINT WORKER
// ============================================================

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      try {
        return await route(request, env);
      } catch (e) {
        return fail(e.message || 'Kesalahan server.', 500);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
