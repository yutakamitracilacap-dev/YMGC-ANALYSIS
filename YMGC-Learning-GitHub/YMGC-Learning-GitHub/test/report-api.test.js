import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

const env = {
  SUPABASE_URL: 'https://mock.supabase.co',
  SUPABASE_ANON_KEY: 'mock-anon',
  SUPABASE_SERVICE_ROLE_KEY: 'mock-service',
  ASSETS: { fetch: async () => new Response('asset') }
};

async function withMockUser(role, run) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname === '/auth/v1/user') {
      return Response.json({ id: 'auth-user-1' });
    }
    if (url.pathname === '/rest/v1/peserta' && url.searchParams.has('auth_user_id')) {
      return Response.json(role === 'siswa'
        ? [{ id: 'peserta-1', nama: 'Siswa Uji', kelas: '2', akses_learning: true, wajib_ganti_password: false }]
        : []);
    }
    if (url.pathname === '/rest/v1/admin_akun') {
      return Response.json([{ id: 1, username: 'admin', role, aktif: true }]);
    }
    if (url.pathname === '/rest/v1/peserta') return Response.json([]);
    if (url.pathname === '/rest/v1/raport_mingguan') return Response.json([]);
    if (url.pathname === '/rest/v1/raport_identitas') return Response.json([]);
    if (url.pathname === '/rest/v1/hasil_ujian') return Response.json([]);
    if (url.pathname === '/rest/v1/hasil_kategori') return Response.json([]);
    return Response.json({ message: `Unexpected mock URL: ${url.pathname}${url.search}` }, { status: 500 });
  };
  try { return await run(); }
  finally { globalThis.fetch = originalFetch; }
}

test('admin can open the report student list through the Worker route', async () => {
  await withMockUser('admin', async () => {
    const response = await worker.fetch(new Request('https://ymgc.test/api/admin/raport', {
      headers: { Authorization: 'Bearer mock-token' }
    }), env, {});
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.ok, true);
    assert.deepEqual(data.rows, []);
  });
});

test('student cannot access the admin report list', async () => {
  await withMockUser('siswa', async () => {
    const response = await worker.fetch(new Request('https://ymgc.test/api/admin/raport', {
      headers: { Authorization: 'Bearer mock-token' }
    }), env, {});
    assert.equal(response.status, 403);
  });
});


test('dashboard still loads when the separate Data Siswa connection is not configured', async () => {
  await withMockUser('admin', async () => {
    const response = await worker.fetch(new Request('https://ymgc.test/api/admin/dashboard', {
      headers: { Authorization: 'Bearer mock-token' }
    }), env, {});
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.ok, true);
    assert.deepEqual(data.grafik_batch, []);
    assert.match(data.data_siswa_error, /DATA_SISWA_SUPABASE_URL/);
  });
});
